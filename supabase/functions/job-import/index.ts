// job-import — gathers vacancies from the public sources an admin lists in
// /admin/import (0110) and turns each into an ordinary vacancy. Nobody runs
// it by hand: the cron in 0110 calls it every two minutes with x-edge-secret.
//
// One run works for under a minute (the edge runtime stops a worker at 60 s),
// so it is built to be cut anywhere and picked up by the next run:
//   1. claims the sources that are due (claim_import_sources) and reads them,
//      several at a time:
//        telegram  https://t.me/s/<channel>   new posts since the last run,
//                  paging back when more than one page was posted meanwhile
//        rss       the feed's items
//        web       the page, cut into pieces
//      and stores each new post in imported_posts (once per source+id);
//   2. meanwhile several readers each claim one unread post at a time
//      (claim_import_posts), read it with Claude (structured output) and hand
//      every vacancy in it to import_vacancy(), which opens it — or holds it
//      as a draft when the source is set to review or the text shows a fraud
//      signal. A text already read from any source is a duplicate, not read
//      again.
//
// Without a Claude API key step 1 still collects posts; they wait as "new"
// until a key is saved in the admin panel (Integratsiyalar).
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET
// Optional: ANTHROPIC_API_KEY (fallback for the admin panel's key),
//           JOB_IMPORT_CONCURRENCY (readers at once, 8)

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";
import { callClaudeJson } from "../_shared/claude.ts";
import { claudeModel, integrationKey } from "../_shared/integrations.ts";
import {
  type FetchedPost,
  IMPORT_SYSTEM,
  importContent,
  importSchema,
  isRecent,
  modelFailure,
  pageToText,
  parseFeed,
  parseTelegramPage,
  readImportedVacancies,
  robotsAllows,
  settlePay,
  splitForReading,
  telegramChannelTitle,
  telegramPostNumbers,
  textHash,
  USER_AGENT,
  worthReading,
} from "../_shared/job-import.ts";

interface Source {
  id: string;
  kind: "telegram" | "rss" | "web";
  handle: string;
  title: string | null;
  interval_minutes: number;
  last_cursor: string | null;
}

interface ClaimedPost {
  post_id: string;
  source_kind: Source["kind"];
  text_hash: string;
  raw_text: string;
  attempts: number;
  posted_at?: string | null;
}

// The worker is killed at 60 s. Sources are started for the first 12 s, a
// reader takes a new post for the first 24 s, and a model call is cut at 50 s:
// so every call gets at least 26 s and the response still leaves in time.
const SOURCES_UNTIL_MS = 12_000;
const CLAIM_UNTIL_MS = 24_000;
const RUN_UNTIL_MS = 50_000;
const MODEL_TIMEOUT_MS = 40_000;

const MAX_SOURCES_PER_RUN = 40;
const SOURCES_AT_ONCE = 8;
const MAX_VACANCIES_PER_POST = 12;
/** Extra Telegram pages to walk back when a channel posted more than one page. */
const MAX_EXTRA_PAGES = 3;

async function get(url: string): Promise<string> {
  const resp = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "text/html,application/xml;q=0.9,*/*;q=0.8" },
    signal: AbortSignal.timeout(8_000),
    redirect: "follow",
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const text = await resp.text();
  return text.slice(0, 2_000_000);
}

const robotsCache = new Map<string, string>();
async function allowedByRobots(url: string): Promise<boolean> {
  const u = new URL(url);
  let txt = robotsCache.get(u.origin);
  if (txt === undefined) {
    try {
      const resp = await fetch(`${u.origin}/robots.txt`, {
        headers: { "user-agent": USER_AGENT },
        signal: AbortSignal.timeout(5_000),
      });
      txt = resp.ok ? await resp.text() : "";
    } catch {
      txt = "";
    }
    robotsCache.set(u.origin, txt);
  }
  return robotsAllows(txt, u.pathname + u.search);
}

async function categorySlugs(supa: SupabaseClient): Promise<string[]> {
  const { data } = await supa.from("job_categories").select("slug, is_active");
  return (data ?? [])
    .filter((c: { is_active?: boolean }) => c.is_active !== false)
    .map((c: { slug: string }) => c.slug);
}

async function extract(
  apiKey: string,
  slugs: string[],
  text: string,
  postedAt: string | null | undefined,
  timeoutMs: number,
): Promise<{ is_vacancy: boolean; vacancies: Record<string, unknown>[] }> {
  const out = await callClaudeJson(apiKey, {
    model: await claudeModel({ use: "import" }),
    system: IMPORT_SYSTEM,
    cacheSystem: true,
    content: importContent(text, postedAt),
    schema: importSchema(slugs),
    effort: "low",
    maxTokens: 8000,
  }, { timeoutMs });
  const read = readImportedVacancies(text, out);
  return { ...read, vacancies: settlePay(text, read.vacancies) };
}

/** Stores [posts] for [source]; returns how many were new. */
async function store(supa: SupabaseClient, source: Source, posts: FetchedPost[]): Promise<number> {
  if (posts.length === 0) return 0;
  const rows = posts.map((p) => ({
    source_id: source.id,
    external_id: p.externalId.slice(0, 300),
    external_url: p.url,
    text_hash: textHash(p.text),
    raw_text: p.text.slice(0, 20_000),
    posted_at: p.postedAt && Number.isFinite(Date.parse(p.postedAt)) ? p.postedAt : null,
  }));
  const { data, error } = await supa
    .from("imported_posts")
    .upsert(rows, { onConflict: "source_id,external_id", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}

/**
 * A channel's posts after [last]. The public page shows the latest ~20; when
 * the channel posted more than that since the last read (or on the first
 * read, while the posts are still recent) the pages before it are read too.
 */
async function readTelegram(
  source: Source,
  startedAt: number,
): Promise<{ posts: FetchedPost[]; cursor: string | null; title: string | null }> {
  const base = `https://t.me/s/${encodeURIComponent(source.handle)}`;
  const last = Number(source.last_cursor ?? 0);
  let html = await get(base);
  if (!html.includes("tgme_widget_message")) {
    throw new Error("no public posts page (a private channel, a group, or a wrong name)");
  }
  const title = telegramChannelTitle(html);
  let numbers = telegramPostNumbers(html, source.handle);
  let page = parseTelegramPage(html, source.handle);
  let all = page;
  const top = Math.max(last, ...numbers);
  for (let extra = 0; extra < MAX_EXTRA_PAGES && numbers.length > 0; extra++) {
    const lowest = Math.min(...numbers);
    // Reached what was read before, or the channel's first post.
    if (lowest <= last + 1 || lowest <= 1) break;
    // Pages run oldest first: once a page starts with an old post, the ones
    // before it are older still.
    if (page.length > 0 && !isRecent(page[0].postedAt)) break;
    if (Date.now() - startedAt > SOURCES_UNTIL_MS + 4_000) break;
    html = await get(`${base}?before=${lowest}`);
    numbers = telegramPostNumbers(html, source.handle);
    page = parseTelegramPage(html, source.handle);
    all = [...page, ...all];
  }
  const seen = new Set<string>();
  const posts = all.filter((p) => {
    if (seen.has(p.externalId)) return false;
    seen.add(p.externalId);
    return Number(p.externalId) > last && isRecent(p.postedAt);
  });
  return { posts, cursor: top > 0 ? String(top) : null, title };
}

async function readSource(
  supa: SupabaseClient,
  source: Source,
  startedAt: number,
): Promise<{ found: number; cursor: string | null; title?: string | null }> {
  if (source.kind === "telegram") {
    const { posts, cursor, title } = await readTelegram(source, startedAt);
    return { found: await store(supa, source, posts), cursor, title };
  }

  if (!(await allowedByRobots(source.handle))) throw new Error("robots.txt disallows this URL");

  if (source.kind === "rss") {
    const posts = parseFeed(await get(source.handle)).filter((p) => isRecent(p.postedAt, Date.now(), 7));
    return { found: await store(supa, source, posts), cursor: source.last_cursor };
  }

  // web: the page is cut into pieces, each read as a post of its own. A piece
  // is identified by its text, so a page that did not change costs nothing.
  const text = pageToText(await get(source.handle), source.handle);
  const posts = splitForReading(text)
    .filter(worthReading)
    .map((piece) => ({
      externalId: textHash(piece),
      url: source.handle,
      text: piece,
      postedAt: null,
    }));
  return { found: await store(supa, source, posts), cursor: source.last_cursor };
}

/** Runs [task] over [items], [limit] at a time. */
async function pool<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await task(items[next++]);
  });
  await Promise.all(workers);
}

async function readSources(
  supa: SupabaseClient,
  startedAt: number,
): Promise<Record<string, unknown>[]> {
  const { data, error } = await supa.rpc("claim_import_sources", { p_limit: MAX_SOURCES_PER_RUN });
  if (error) throw new Error(error.message);
  const read: Record<string, unknown>[] = [];
  await pool((data ?? []) as Source[], SOURCES_AT_ONCE, async (source) => {
    if (Date.now() - startedAt > SOURCES_UNTIL_MS) {
      // Out of time before this one was started: due again on the next run.
      await supa.from("import_sources")
        .update({ last_run_at: new Date(Date.now() - source.interval_minutes * 60_000).toISOString() })
        .eq("id", source.id);
      return;
    }
    try {
      const { found, cursor, title } = await readSource(supa, source, startedAt);
      await supa.from("import_sources").update({
        last_run_at: new Date().toISOString(),
        last_cursor: cursor,
        last_found: found,
        last_error: null,
        // A channel added by its @name alone is shown under its own name.
        ...(!source.title && title ? { title } : {}),
      }).eq("id", source.id);
      read.push({ source: source.handle, found });
    } catch (e) {
      const msg = String(e instanceof Error ? e.message : e).slice(0, 500);
      await supa.from("import_sources").update({
        last_run_at: new Date().toISOString(),
        last_error: msg,
        last_found: 0,
      }).eq("id", source.id);
      read.push({ source: source.handle, error: msg });
    }
  });
  return read;
}

type Tally = Record<string, number>;

/** Reads one claimed post. Returns false when the model API is refusing us. */
async function readPost(
  supa: SupabaseClient,
  apiKey: string,
  slugs: string[],
  post: ClaimedPost,
  startedAt: number,
  tally: Tally,
): Promise<boolean> {
  const count = (key: string, n = 1) => {
    tally[key] = (tally[key] ?? 0) + n;
  };
  const mark = async (status: string, reason: string | null = null, attempts?: number) => {
    count(status);
    await supa.from("imported_posts").update({
      status,
      reason,
      processed_at: new Date().toISOString(),
      claimed_at: null,
      ...(attempts != null ? { attempts } : {}),
    }).eq("id", post.post_id);
  };
  /** Back in the queue for a later run. */
  const release = (patch: Record<string, unknown> = {}) =>
    supa.from("imported_posts").update({ claimed_at: null, ...patch }).eq("id", post.post_id);

  // The same text, already read from this or another source. A post that
  // failed was never read, so its twin still gets a try.
  const { count: seen } = await supa
    .from("imported_posts")
    .select("id", { count: "exact", head: true })
    .eq("text_hash", post.text_hash)
    .neq("id", post.post_id)
    .not("status", "in", "(new,failed)");
  if ((seen ?? 0) > 0) {
    await mark("duplicate");
    return true;
  }
  if (!worthReading(post.raw_text)) {
    await mark("not_vacancy", "too short");
    return true;
  }

  try {
    const timeoutMs = Math.min(MODEL_TIMEOUT_MS, RUN_UNTIL_MS - (Date.now() - startedAt));
    const { is_vacancy, vacancies } = await extract(apiKey, slugs, post.raw_text, post.posted_at, timeoutMs);
    if (!is_vacancy) {
      await mark("not_vacancy");
      return true;
    }
    let imported = 0;
    let rejected = 0;
    let lastError: string | null = null;
    for (const v of vacancies.slice(0, MAX_VACANCIES_PER_POST)) {
      const { data, error } = await supa.rpc("import_vacancy", { p_post_id: post.post_id, p_vacancy: v });
      if (error) lastError = error.message;
      else if (data) imported++;
      else rejected++;
    }
    // import_vacancy marks the post (imported, duplicate or rejected) itself.
    if (imported > 0) count("imported", imported);
    if (rejected > 0) count("rejected", rejected);
    if (imported === 0 && rejected === 0) {
      await mark("failed", (lastError ?? "no vacancy").slice(0, 500), (post.attempts ?? 0) + 1);
    }
    return true;
  } catch (e) {
    const reason = String(e instanceof Error ? e.message : e).slice(0, 500);
    if (modelFailure(e) === "stop") {
      await release({ reason });
      tally.stopped = 1;
      console.error("job-import: model API refused", reason);
      return false;
    }
    const attempts = (post.attempts ?? 0) + 1;
    if (attempts < 3) {
      await release({ attempts, reason });
      count("retry");
    } else {
      await mark("failed", reason, attempts);
    }
    return true;
  }
}

/**
 * Readers that each take one unread post at a time until the queue is empty
 * (and the sources are all read), the time to start a new post is up, or the
 * model API refuses.
 */
async function readQueue(
  supa: SupabaseClient,
  apiKey: string,
  slugs: string[],
  readers: number,
  startedAt: number,
  sourcesDone: () => boolean,
): Promise<Tally> {
  const tally: Tally = { imported: 0, not_vacancy: 0, duplicate: 0, failed: 0 };
  let stop = false;
  const reader = async () => {
    while (!stop && Date.now() - startedAt < CLAIM_UNTIL_MS) {
      const { data, error } = await supa.rpc("claim_import_posts", { p_limit: 1 });
      if (error) {
        console.error("job-import: claim failed", error.message);
        return;
      }
      const post = (data as ClaimedPost[] | null)?.[0];
      if (!post) {
        if (sourcesDone()) return;
        // The sources are still being read: their posts are about to arrive.
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      if (!(await readPost(supa, apiKey, slugs, post, startedAt, tally))) stop = true;
    }
  };
  await Promise.all(Array.from({ length: readers }, reader));
  return tally;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = requireEdgeSecret(req);
  if (denied) return denied;

  const startedAt = Date.now();
  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const apiKey = await integrationKey("anthropic_api_key");
  const readers = Math.max(1, Math.min(16, Number(Deno.env.get("JOB_IMPORT_CONCURRENCY") ?? 8) || 8));

  let sourcesDone = false;
  const sources = readSources(supa, startedAt)
    .catch((e) => [{ error: String(e instanceof Error ? e.message : e).slice(0, 500) }])
    .finally(() => {
      sourcesDone = true;
    });

  const processed = apiKey
    ? await readQueue(supa, apiKey, await categorySlugs(supa), readers, startedAt, () => sourcesDone)
    : { skipped: "the Claude API key is not set (admin → Integratsiyalar)" };

  return json({ ok: true, read: await sources, processed, ms: Date.now() - startedAt });
});

// job-import — gathers vacancies from the public sources an admin lists in
// /admin/import (0107) and turns each into an ordinary vacancy.
//
// Called by a cron (go-live §5) with x-edge-secret. One run:
//   1. reads every active source that is due (its interval has passed):
//        telegram  https://t.me/s/<channel>   new posts since the last run
//        rss       the feed's items
//        web       the page, read by the model into its list of vacancies
//      and stores each new post in imported_posts (once per source+id; a text
//      seen before in any source is marked a duplicate, not read again);
//   2. reads up to JOB_IMPORT_BATCH new posts with Claude (structured output)
//      and hands each vacancy to import_vacancy(), which files it as a draft
//      for review or, for an auto-publish source, opens it.
//
// Without ANTHROPIC_API_KEY step 1 still collects Telegram and RSS posts; they
// wait as "new" until a key is set. Web pages need the model to be read at all.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, EDGE_SHARED_SECRET
// Optional: ANTHROPIC_API_KEY, JOB_IMPORT_BATCH (default 25 posts a run)

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";
import { callClaudeJson } from "../_shared/claude.ts";
import {
  EXTRACTION_SYSTEM,
  extractionSchema,
  type FetchedPost,
  isRecent,
  pageToText,
  parseFeed,
  parseTelegramPage,
  robotsAllows,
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
  last_run_at: string | null;
  last_cursor: string | null;
}

const MAX_SOURCES_PER_RUN = 12;
const MAX_VACANCIES_PER_POST = 5;

async function get(url: string): Promise<string> {
  const resp = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "text/html,application/xml;q=0.9,*/*;q=0.8" },
    signal: AbortSignal.timeout(15_000),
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
        signal: AbortSignal.timeout(8_000),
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
): Promise<{ is_vacancy: boolean; vacancies: Record<string, unknown>[] }> {
  const out = await callClaudeJson(apiKey, {
    system: EXTRACTION_SYSTEM,
    content: text,
    schema: extractionSchema(slugs),
    effort: "low",
    maxTokens: 8000,
  });
  const vacancies = Array.isArray(out.vacancies)
    ? (out.vacancies as Record<string, unknown>[]).filter(
      (v) => v && typeof v.title === "string" && v.title.trim() !== "",
    )
    : [];
  return { is_vacancy: out.is_vacancy === true && vacancies.length > 0, vacancies };
}

/** Stores [posts] for [source]; returns how many were new. */
async function store(supa: SupabaseClient, source: Source, posts: FetchedPost[]): Promise<number> {
  if (posts.length === 0) return 0;
  const rows = posts.map((p) => ({
    source_id: source.id,
    external_id: p.externalId,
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

async function readSource(
  supa: SupabaseClient,
  source: Source,
  apiKey: string | undefined,
  slugs: string[],
): Promise<{ found: number; cursor: string | null }> {
  if (source.kind === "telegram") {
    const html = await get(`https://t.me/s/${encodeURIComponent(source.handle)}`);
    const last = Number(source.last_cursor ?? 0);
    const all = parseTelegramPage(html, source.handle);
    const posts = all.filter((p) => Number(p.externalId) > last && isRecent(p.postedAt));
    const max = all.reduce((m, p) => Math.max(m, Number(p.externalId)), last);
    return { found: await store(supa, source, posts), cursor: max > 0 ? String(max) : null };
  }

  if (!(await allowedByRobots(source.handle))) throw new Error("robots.txt disallows this URL");

  if (source.kind === "rss") {
    const posts = parseFeed(await get(source.handle)).filter((p) => isRecent(p.postedAt, Date.now(), 7));
    return { found: await store(supa, source, posts), cursor: source.last_cursor };
  }

  // web: the page is read by the model into its vacancies, each stored as a
  // post of its own and imported right away.
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  const text = pageToText(await get(source.handle), source.handle);
  if (!worthReading(text)) return { found: 0, cursor: source.last_cursor };
  const { vacancies } = await extract(apiKey, slugs, text);
  let found = 0;
  for (const v of vacancies.slice(0, 40)) {
    const url = typeof v.url === "string" && /^https?:\/\//.test(v.url) ? v.url : null;
    const summary = [v.title, v.company_name, v.city, v.description].filter(Boolean).join("\n");
    const externalId = url ?? textHash(summary);
    const { data } = await supa
      .from("imported_posts")
      .upsert({
        source_id: source.id,
        external_id: externalId.slice(0, 300),
        external_url: url ?? source.handle,
        text_hash: textHash(summary),
        raw_text: summary.slice(0, 20_000),
        status: "new",
      }, { onConflict: "source_id,external_id", ignoreDuplicates: true })
      .select("id");
    const postId = data?.[0]?.id as string | undefined;
    if (!postId) continue; // seen on an earlier run
    found++;
    const { error } = await supa.rpc("import_vacancy", { p_post_id: postId, p_vacancy: v });
    if (error) {
      await supa.from("imported_posts")
        .update({ status: "failed", reason: error.message.slice(0, 500), attempts: 1 })
        .eq("id", postId);
    }
  }
  return { found, cursor: source.last_cursor };
}

async function processQueue(
  supa: SupabaseClient,
  apiKey: string,
  slugs: string[],
  batch: number,
): Promise<Record<string, number>> {
  const tally: Record<string, number> = { imported: 0, not_vacancy: 0, duplicate: 0, failed: 0 };
  const { data: posts } = await supa
    .from("imported_posts")
    .select("id, text_hash, raw_text, attempts")
    .eq("status", "new")
    .order("created_at", { ascending: true })
    .limit(batch);

  for (const post of posts ?? []) {
    const mark = async (status: string, reason: string | null = null, attempts?: number) => {
      tally[status] = (tally[status] ?? 0) + 1;
      await supa.from("imported_posts").update({
        status,
        reason,
        processed_at: new Date().toISOString(),
        ...(attempts != null ? { attempts } : {}),
      }).eq("id", post.id);
    };

    // The same text, already read from this or another source.
    const { count } = await supa
      .from("imported_posts")
      .select("id", { count: "exact", head: true })
      .eq("text_hash", post.text_hash)
      .neq("id", post.id)
      .neq("status", "new");
    if ((count ?? 0) > 0) {
      await mark("duplicate");
      continue;
    }
    if (!worthReading(post.raw_text)) {
      await mark("not_vacancy", "too short");
      continue;
    }

    try {
      const { is_vacancy, vacancies } = await extract(apiKey, slugs, post.raw_text);
      if (!is_vacancy) {
        await mark("not_vacancy");
        continue;
      }
      let imported = 0;
      let lastError: string | null = null;
      for (const v of vacancies.slice(0, MAX_VACANCIES_PER_POST)) {
        const { error } = await supa.rpc("import_vacancy", { p_post_id: post.id, p_vacancy: v });
        if (error) lastError = error.message;
        else imported++;
      }
      if (imported > 0) tally.imported += imported;
      else await mark("failed", (lastError ?? "no vacancy").slice(0, 500), (post.attempts ?? 0) + 1);
    } catch (e) {
      const attempts = (post.attempts ?? 0) + 1;
      // A transient failure (timeout, overload) is retried on the next runs.
      if (attempts < 3) {
        await supa.from("imported_posts").update({ attempts, reason: String(e).slice(0, 500) })
          .eq("id", post.id);
        tally.failed++;
      } else {
        await mark("failed", String(e).slice(0, 500), attempts);
      }
    }
  }
  return tally;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const denied = requireEdgeSecret(req);
  if (denied) return denied;

  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY") || undefined;
  const batch = Math.max(1, Math.min(200, Number(Deno.env.get("JOB_IMPORT_BATCH") ?? 25) || 25));

  const { data: sources, error } = await supa
    .from("import_sources")
    .select("id, kind, handle, title, interval_minutes, last_run_at, last_cursor")
    .eq("is_active", true)
    .order("last_run_at", { ascending: true, nullsFirst: true });
  if (error) return json({ ok: false, error: "sources unavailable" }, 500);

  const now = Date.now();
  const due = ((sources ?? []) as Source[]).filter((s) =>
    !s.last_run_at || now - Date.parse(s.last_run_at) >= s.interval_minutes * 60_000
  ).slice(0, MAX_SOURCES_PER_RUN);

  const slugs = await categorySlugs(supa);
  const read: Record<string, unknown>[] = [];
  for (const source of due) {
    try {
      const { found, cursor } = await readSource(supa, source, apiKey, slugs);
      await supa.from("import_sources").update({
        last_run_at: new Date().toISOString(),
        last_cursor: cursor,
        last_found: found,
        last_error: null,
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
  }

  const processed = apiKey
    ? await processQueue(supa, apiKey, slugs, batch)
    : { skipped: "ANTHROPIC_API_KEY is not set" };

  return json({ ok: true, read, processed });
});

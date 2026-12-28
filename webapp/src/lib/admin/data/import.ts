import "server-only";

import type {
  AdminImportFailedRow,
  AdminImportSourceRow,
  AdminImportStats,
  AdminImportedJobRow,
} from "../types";
import { importRefusal, type ImportRefusal } from "../import-refusal";
import { adminReadClient } from "./shared";

/** Every import source (0110); the catalogue (0112) alone is a few hundred. */
export async function getAdminImportSources(): Promise<
  AdminImportSourceRow[] | null
> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("import_sources")
      .select(
        "id, kind, handle, title, default_region, auto_publish, is_active, interval_minutes, last_run_at, last_found, last_error, job_categories(name)",
      )
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const cat = r.job_categories as { name?: string } | null;
      return {
        id: String(r.id),
        kind: r.kind as AdminImportSourceRow["kind"],
        handle: String(r.handle),
        title: r.title ? String(r.title) : null,
        defaultRegion: r.default_region ? String(r.default_region) : null,
        categoryName: cat?.name ? String(cat.name) : null,
        autoPublish: Boolean(r.auto_publish),
        isActive: Boolean(r.is_active),
        intervalMinutes: Number(r.interval_minutes ?? 30),
        lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
        lastFound: Number(r.last_found ?? 0),
        lastError: r.last_error ? String(r.last_error) : null,
      };
    });
  } catch (e) {
    console.error("getAdminImportSources failed", e);
    return [];
  }
}

/** Imported vacancies waiting for review, newest first. */
export async function getAdminImportQueue(
  limit = 50,
): Promise<AdminImportedJobRow[] | null> {
  const client = await adminReadClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("jobs")
      .select(
        "id, title, region, city, district, salary_min, salary_max, currency, description, source_name, source_url, created_at, companies(name)",
      )
      .not("source_url", "is", null)
      .eq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const company = r.companies as { name?: string } | null;
      const place = [r.region, r.district ?? r.city]
        .filter((x) => typeof x === "string" && x)
        .filter((x, i, a) => a.indexOf(x) === i)
        .join(", ");
      return {
        id: String(r.id),
        title: String(r.title ?? ""),
        companyName: company?.name ? String(company.name) : "",
        place,
        salaryMin: r.salary_min == null ? null : Number(r.salary_min),
        salaryMax: r.salary_max == null ? null : Number(r.salary_max),
        currency: String(r.currency ?? "UZS"),
        description: String(r.description ?? ""),
        sourceName: r.source_name ? String(r.source_name) : null,
        sourceUrl: String(r.source_url),
        createdAt: String(r.created_at ?? ""),
      };
    });
  } catch (e) {
    console.error("getAdminImportQueue failed", e);
    return [];
  }
}

const STATUSES = [
  "new",
  "imported",
  "not_vacancy",
  "duplicate",
  "failed",
] as const;

/** Posts read in the last 24 hours, by outcome. */
export async function getAdminImportStats(): Promise<AdminImportStats | null> {
  const client = await adminReadClient();
  if (!client) return null;
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const counts = await Promise.all(
    STATUSES.map(async (status) => {
      const { count } = await client
        .from("imported_posts")
        .select("id", { count: "exact", head: true })
        .eq("status", status)
        .gte("created_at", since);
      return count ?? 0;
    }),
  );
  // Posts closed unread because they were too old (0124). Counted by when
  // they were closed: a backlog's posts were queued days before.
  const { count: stale } = await client
    .from("imported_posts")
    .select("id", { count: "exact", head: true })
    .eq("status", "rejected")
    .like("reason", "stale:%")
    .gte("processed_at", since);
  return {
    ...Object.fromEntries(STATUSES.map((s, i) => [s, counts[i]])),
    stale: stale ?? 0,
  } as unknown as AdminImportStats;
}

/** The latest posts that could not be read, with the reason. */
export async function getAdminImportFailures(
  limit = 10,
): Promise<AdminImportFailedRow[]> {
  const client = await adminReadClient();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from("imported_posts")
      .select("id, external_url, reason, raw_text, import_sources(handle)")
      .eq("status", "failed")
      .order("processed_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      const src = r.import_sources as { handle?: string } | null;
      return {
        id: String(r.id),
        source: src?.handle ? String(src.handle) : "",
        url: r.external_url ? String(r.external_url) : null,
        reason: String(r.reason ?? ""),
        text: String(r.raw_text ?? "").slice(0, 280),
      };
    });
  } catch (e) {
    console.error("getAdminImportFailures failed", e);
    return [];
  }
}

/**
 * Why nothing is being read right now, or null. A post the API refused goes
 * back in the queue with the refusal as its note; once reading works again the
 * post is read and the note goes with it.
 */
export async function getAdminImportRefusal(): Promise<ImportRefusal | null> {
  const client = await adminReadClient();
  if (!client) return null;
  const { data, error } = await client
    .from("imported_posts")
    .select("reason")
    .eq("status", "new")
    .like("reason", "anthropic %")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) {
    console.error("getAdminImportRefusal failed", error.message);
    return null;
  }
  return importRefusal(data?.[0]?.reason as string | undefined);
}

// meili-sync — keeps the `jobs` Meilisearch index in sync with Postgres.
//
// Invoked by two Postgres triggers (see 0021_meili_search.sql):
//   - on `jobs` (INSERT / UPDATE / DELETE) → payload has table = "jobs"
//   - on `companies` (UPDATE of name / verified / blocked_at) → payload has
//     table = "companies", and we re-index (or delete, if blocked) all open
//     jobs of that company so denormalised fields stay fresh.
//
// Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MEILI_HOST,
// MEILI_API_KEY (must have documents.* + indexes.* permissions),
// EDGE_SHARED_SECRET.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, json } from "../_shared/cors.ts";
import { requireEdgeSecret } from "../_shared/auth.ts";
import {
  deleteDocument,
  ensureJobsIndex,
  toMeiliJobDoc,
  upsertDocuments,
} from "../_shared/meili.ts";

let indexInitialised = false;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const denied = requireEdgeSecret(req);
  if (denied) return denied;

  if (!Deno.env.get("MEILI_HOST") || !Deno.env.get("MEILI_API_KEY")) {
    return json({ skipped: "meili not configured" });
  }

  if (!indexInitialised) {
    await ensureJobsIndex();
    indexInitialised = true;
  }

  const payload = await req.json();
  const table: string = payload.table ?? "jobs";
  const type: "INSERT" | "UPDATE" | "DELETE" = payload.type;
  const record = payload.record ?? null;
  const oldRecord = payload.old_record ?? null;

  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  if (table === "companies") {
    const companyId = record?.id ?? oldRecord?.id;
    if (!companyId) return json({ ok: true, noop: true });

    const { data: jobs } = await supa
      .from("jobs")
      .select("*")
      .eq("company_id", companyId);
    if (!jobs || jobs.length === 0) return json({ ok: true, count: 0 });

    // If the company itself was blocked by moderation, purge all of its jobs
    // from Meilisearch immediately so search matches `job_feed`.
    if (record?.blocked_at) {
      for (const j of jobs) {
        await deleteDocument(String(j.id));
      }
      return json({ ok: true, deleted: jobs.length });
    }

    const openJobs = jobs.filter((j) => j.status === "open" && !j.blocked_at);
    if (openJobs.length === 0) return json({ ok: true, count: 0 });

    const categoryIds = Array.from(
      new Set(openJobs.map((j) => j.category_id).filter(Boolean)),
    );
    const { data: categories } = categoryIds.length
      ? await supa.from("job_categories").select("id, slug").in("id", categoryIds)
      : { data: [] as Array<{ id: string; slug: string }> };
    const catMap = new Map((categories ?? []).map((c) => [c.id, c]));

    const docs = openJobs.map((j) =>
      toMeiliJobDoc(j, record, j.category_id ? catMap.get(j.category_id) : null)
    );
    await upsertDocuments(docs);
    return json({ ok: true, count: docs.length });
  }

  // table === "jobs"
  if (type === "DELETE") {
    const id = String(oldRecord?.id ?? "");
    if (id) await deleteDocument(id);
    return json({ ok: true, deleted: id });
  }

  const job = record;
  if (!job?.id) return json({ ok: false, error: "missing job id" }, 400);

  const notOpen = job.status !== "open" || Boolean(job.blocked_at);
  if (notOpen) {
    await deleteDocument(String(job.id));
    return json({ ok: true, deleted: job.id, status: job.status });
  }

  const [{ data: company }, { data: category }] = await Promise.all([
    supa
      .from("companies")
      .select("name, logo_url, verified, blocked_at")
      .eq("id", job.company_id)
      .maybeSingle(),
    job.category_id
      ? supa
        .from("job_categories")
        .select("slug")
        .eq("id", job.category_id)
        .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (company?.blocked_at) {
    await deleteDocument(String(job.id));
    return json({ ok: true, deleted: job.id, status: "company_blocked" });
  }

  await upsertDocuments([toMeiliJobDoc(job, company, category)]);
  return json({ ok: true, upserted: job.id });
});

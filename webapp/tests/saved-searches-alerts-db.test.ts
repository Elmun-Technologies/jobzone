// @vitest-environment node
// Exercises migration 0092 in PGlite: saved_searches write guards, alert
// filtering (blocked jobs/companies, dismissed jobs, self-posts, wildcard
// escaping), and my_bookmarked_jobs / my_applied_jobs effective status.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const migration0092 = readFileSync(
  new URL(
    "../../supabase/migrations/0092_saved_searches_alerts_and_job_status_views.sql",
    import.meta.url,
  ),
  "utf8",
);

const seeker = "00000000-0000-0000-0000-000000000021";
const employer = "00000000-0000-0000-0000-000000000022";
const otherUser = "00000000-0000-0000-0000-000000000023";
const goodCo = "00000000-0000-0000-0000-000000000031";
const blockedCo = "00000000-0000-0000-0000-000000000032";

async function asAuth<T>(
  userId: string,
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query(
      "select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true)",
      [userId],
    );
    return run(tx);
  });
}

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create table public.profiles (
      id uuid primary key
    );

    create table public.companies (
      id uuid primary key,
      name text not null,
      blocked_at timestamptz
    );

    create table public.job_categories (
      id uuid primary key default gen_random_uuid(),
      name text not null
    );

    create table public.jobs (
      id uuid primary key default gen_random_uuid(),
      company_id uuid not null references public.companies(id) on delete cascade,
      posted_by uuid references public.profiles(id),
      category_id uuid references public.job_categories(id),
      title text not null,
      city text,
      status text not null default 'open',
      blocked_at timestamptz,
      posted_at timestamptz not null default now(),
      expires_at timestamptz
    );

    create table public.saved_searches (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      name text not null,
      keywords text,
      city text,
      last_alerted_at timestamptz not null default (now() - interval '1 hour'),
      created_at timestamptz not null default now()
    );

    create table public.company_follows (
      profile_id uuid not null references public.profiles(id) on delete cascade,
      company_id uuid not null references public.companies(id) on delete cascade,
      last_alerted_at timestamptz not null default (now() - interval '1 hour'),
      primary key (profile_id, company_id)
    );

    create table public.dismissed_jobs (
      profile_id uuid not null references public.profiles(id) on delete cascade,
      job_id uuid not null references public.jobs(id) on delete cascade,
      dismissed_at timestamptz not null default now(),
      primary key (profile_id, job_id)
    );

    create table public.bookmarks (
      id uuid primary key default gen_random_uuid(),
      profile_id uuid not null references public.profiles(id) on delete cascade,
      job_id uuid not null references public.jobs(id) on delete cascade
    );

    create table public.applications (
      id uuid primary key default gen_random_uuid(),
      applicant_id uuid not null references public.profiles(id) on delete cascade,
      job_id uuid not null references public.jobs(id) on delete cascade
    );

    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      recipient_id uuid not null references public.profiles(id) on delete cascade,
      type text not null,
      title text not null,
      body text,
      data jsonb not null default '{}',
      is_read boolean not null default false,
      created_at timestamptz not null default now()
    );

    alter table public.saved_searches enable row level security;
    create policy "saved_searches own"
      on public.saved_searches for all to authenticated
      using (auth.uid() = profile_id)
      with check (auth.uid() = profile_id);

    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant select, insert, update, delete on public.saved_searches to authenticated;
  `);

  await db.exec(migration0092);
});

beforeEach(async () => {
  await db.exec(`
    truncate
      public.notifications,
      public.applications,
      public.bookmarks,
      public.dismissed_jobs,
      public.company_follows,
      public.saved_searches,
      public.jobs,
      public.companies,
      public.profiles
    cascade
  `);
  await db.query("insert into public.profiles (id) values ($1), ($2), ($3)", [
    seeker,
    employer,
    otherUser,
  ]);
  await db.query(
    "insert into public.companies (id, name, blocked_at) values ($1, 'Elmun Logistics', null), ($2, 'Scam Corp', now())",
    [goodCo, blockedCo],
  );
});

afterAll(async () => {
  await db.close();
});

describe("0092 saved searches, alert matchers, and seeker job views", () => {
  it("rejects empty, blank-name, or wildcard-only saved searches and owner mutation", async () => {
    await expect(
      asAuth(seeker, (tx) =>
        tx.query(
          "insert into public.saved_searches (profile_id, name, keywords, city) values ($1, '   ', 'Oshpaz', null)",
          [seeker],
        ),
      ),
    ).rejects.toThrow(/saved_search_invalid_name/);

    await expect(
      asAuth(seeker, (tx) =>
        tx.query(
          "insert into public.saved_searches (profile_id, name, keywords, city) values ($1, 'Hammasi', '%%%___', '')",
          [seeker],
        ),
      ),
    ).rejects.toThrow(/saved_search_empty_criteria/);

    const savedId = await asAuth(seeker, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "insert into public.saved_searches (profile_id, name, keywords, city) values ($1, '  Oshpaz  ', '  Oshpaz  ', '  Toshkent  ') returning id",
        [seeker],
      );
      return r.rows[0].id;
    });

    await expect(
      db.query(
        "update public.saved_searches set profile_id = $1 where id = $2",
        [otherUser, savedId],
      ),
    ).rejects.toThrow(/saved_search_owner_immutable/);
  });

  it("skips blocked jobs/companies, dismissed jobs, self-posts, and unescaped % wildcards in alert matchers", async () => {
    await asAuth(seeker, (tx) =>
      tx.query(
        "insert into public.saved_searches (profile_id, name, keywords) values ($1, '100% bonus', '100%')",
        [seeker],
      ),
    );
    await db.query(
      "insert into public.company_follows (profile_id, company_id) values ($1, $2), ($1, $3)",
      [seeker, goodCo, blockedCo],
    );

    // 1. Valid open job matching literal '100%' -> alerts via saved_search & company_follow
    const { rows: jValid } = await db.query<{ id: string }>(
      "insert into public.jobs (company_id, posted_by, title, city) values ($1, $2, 'Sotuvchi (100% oylik)', 'Toshkent') returning id",
      [goodCo, employer],
    );
    // 2. Job containing '1000' (must NOT match literal '100%' once % is escaped!)
    await db.query(
      "insert into public.jobs (company_id, posted_by, title, city) values ($1, $2, 'Sotuvchi 1000 UZS', 'Toshkent')",
      [goodCo, employer],
    );
    // 3. Blocked job on goodCo -> must NOT alert
    await db.query(
      "insert into public.jobs (company_id, posted_by, title, blocked_at) values ($1, $2, '100% Blocked Job', now())",
      [goodCo, employer],
    );
    // 4. Open job on blockedCo -> must NOT alert
    await db.query(
      "insert into public.jobs (company_id, posted_by, title) values ($1, $2, '100% Scam Job')",
      [blockedCo, employer],
    );
    // 5. Dismissed job -> must NOT alert
    const { rows: jDismissed } = await db.query<{ id: string }>(
      "insert into public.jobs (company_id, posted_by, title) values ($1, $2, '100% Dismissed Job') returning id",
      [goodCo, employer],
    );
    await db.query(
      "insert into public.dismissed_jobs (profile_id, job_id) values ($1, $2)",
      [seeker, jDismissed[0].id],
    );
    // 6. Self-posted job -> must NOT alert seeker
    await db.query(
      "insert into public.jobs (company_id, posted_by, title) values ($1, $2, '100% Own Job')",
      [goodCo, seeker],
    );

    const ssCount = await db.query<{ n: number }>(
      "select public.run_saved_search_alerts() as n",
    );
    expect(ssCount.rows[0].n).toBe(1);

    const cfCount = await db.query<{ n: number }>(
      "select public.run_company_follow_alerts() as n",
    );
    // For company_follow on goodCo: jValid ('100% oylik') + 'Sotuvchi 1000 UZS' = 2 open non-blocked non-dismissed non-self jobs!
    expect(cfCount.rows[0].n).toBe(2);

    const savedNotifs = await db.query<{ job_id: string }>(
      "select data->>'job_id' as job_id from public.notifications where data->>'source' = 'saved_search'",
    );
    expect(savedNotifs.rows.map((r) => r.job_id)).toEqual([jValid[0].id]);
  });

  it("projects blocked or expired open jobs as 'closed' in my_bookmarked_jobs and my_applied_jobs", async () => {
    const { rows: jobs } = await db.query<{ id: string; title: string }>(`
      insert into public.jobs (company_id, posted_by, title, status, blocked_at, expires_at)
      values
        ('${goodCo}', '${employer}', 'Live Open', 'open', null, now() + interval '7 days'),
        ('${goodCo}', '${employer}', 'Moderated Job', 'open', now(), null),
        ('${blockedCo}', '${employer}', 'Blocked Co Job', 'open', null, null),
        ('${goodCo}', '${employer}', 'Expired Job', 'open', null, now() - interval '1 minute')
      returning id, title
    `);

    for (const j of jobs) {
      await db.query(
        "insert into public.bookmarks (profile_id, job_id) values ($1, $2)",
        [seeker, j.id],
      );
      await db.query(
        "insert into public.applications (applicant_id, job_id) values ($1, $2)",
        [seeker, j.id],
      );
    }

    const bm = await asAuth(seeker, (tx) =>
      tx.query<{ title: string; status: string }>(
        "select title, status from public.my_bookmarked_jobs order by title",
      ),
    );
    expect(bm.rows).toEqual([
      { title: "Blocked Co Job", status: "closed" },
      { title: "Expired Job", status: "closed" },
      { title: "Live Open", status: "open" },
      { title: "Moderated Job", status: "closed" },
    ]);

    const ap = await asAuth(seeker, (tx) =>
      tx.query<{ title: string; status: string }>(
        "select title, status from public.my_applied_jobs order by title",
      ),
    );
    expect(ap.rows).toEqual(bm.rows);
  });
});

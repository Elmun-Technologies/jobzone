-- ---------------------------------------------------------------------------
-- 0124 Vacancy import: stale posts are not read.
--
-- The import queues every post it finds and the model reads the queue. While
-- no Claude key is set (or the model is rate limited) the queue grows; the day
-- reading starts, it would open week-old adverts as today's vacancies and pay
-- for reading them. A channel's first read has the same problem: its public
-- page shows the latest ~20 posts, which on a quiet channel are months old.
--
-- So claim_import_posts() now:
--   * first closes every unread post whose own date (posted_at) is older than
--     import_post_max_age() (3 days) as `rejected`, reason
--     `stale: posted more than 3 days ago`, with no model call;
--   * hands out the newest posts first, so a fresh vacancy is not stuck behind
--     a backlog.
-- A post with no date of its own (a web listing page) is never closed by age:
-- its date is unknown, and the page still lists it.
-- ---------------------------------------------------------------------------

create or replace function public.import_post_max_age()
returns interval
language sql
immutable
as $$ select interval '3 days' $$;

create or replace function public.claim_import_posts(p_limit int default 1)
returns table (
  post_id     uuid,
  source_kind text,
  text_hash   text,
  raw_text    text,
  attempts    int
)
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.imported_posts p
     set status = 'rejected',
         reason = 'stale: posted more than '
                  || extract(day from public.import_post_max_age())::int || ' days ago',
         processed_at = now()
   where p.status = 'new'
     and p.posted_at is not null
     and p.posted_at < now() - public.import_post_max_age();

  return query
  with picked as (
    select p.id
      from public.imported_posts p
     where p.status = 'new'
       and (p.claimed_at is null or p.claimed_at < now() - interval '5 minutes')
     order by coalesce(p.posted_at, p.created_at) desc
     limit greatest(1, least(50, coalesce(p_limit, 1)))
       for update skip locked
  )
  update public.imported_posts p
     set claimed_at = now()
    from picked, public.import_sources s
   where p.id = picked.id
     and s.id = p.source_id
  returning p.id, s.kind, p.text_hash, p.raw_text, p.attempts;
end;
$$;

revoke all on function public.claim_import_posts(int) from public, anon, authenticated;
grant execute on function public.claim_import_posts(int) to service_role;

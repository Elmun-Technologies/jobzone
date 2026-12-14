-- Vacancy import (0124): a post older than three days is closed without a
-- model call, undated posts are kept, and the newest posts are read first.

do $$
declare
  admin_uid uuid := tests.user('admin-stale@test.uz');
  tg  uuid;
  web uuid;
  fresh uuid; mid uuid; old uuid; undated uuid; done uuid;
  got uuid[];
begin
  perform tests.superuser();
  delete from public.imported_posts;
  perform tests.login(admin_uid, admin => true);
  tg  := public.admin_upsert_import_source(null, 'telegram', 'stale_kanal', 'Stale');
  web := public.admin_upsert_import_source(null, 'web', 'https://stale.example/jobs', 'Stale web');
  perform tests.superuser();

  assert public.import_post_max_age() = interval '3 days', 'max age';

  insert into public.imported_posts (source_id, external_id, text_hash, raw_text, posted_at)
    values (tg, '1', md5('s1'), 'Kassir kerak', now() - interval '1 hour') returning id into fresh;
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text, posted_at)
    values (tg, '2', md5('s2'), 'Haydovchi kerak', now() - interval '2 days') returning id into mid;
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text, posted_at)
    values (tg, '3', md5('s3'), 'Oshpaz kerak', now() - interval '4 days') returning id into old;
  -- A web listing has no date of its own, and was queued a week ago.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text, created_at)
    values (web, 'w1', md5('s4'), 'Sotuvchi kerak', now() - interval '7 days') returning id into undated;
  -- An old post that was already read keeps its outcome.
  insert into public.imported_posts (source_id, external_id, text_hash, raw_text, posted_at, status)
    values (tg, '4', md5('s5'), 'Eski', now() - interval '9 days', 'imported') returning id into done;

  -- Newest first: the hour-old post, then the two-day-old one, then the
  -- undated one (queued a week ago).
  got := array(select post_id from public.claim_import_posts(1));
  assert got = array[fresh], 'the newest post was not read first';
  got := array(select post_id from public.claim_import_posts(1));
  assert got = array[mid], 'second newest not next';
  got := array(select post_id from public.claim_import_posts(10));
  assert got = array[undated], 'the undated post was not handed out';

  -- The four-day-old post was closed, never handed out, and says why.
  assert (select status = 'rejected' and reason = 'stale: posted more than 3 days ago'
                 and processed_at is not null and claimed_at is null
            from public.imported_posts where id = old), 'old post not closed as stale';
  assert (select status from public.imported_posts where id = done) = 'imported', 'a read post was changed';
  assert (select status from public.imported_posts where id = undated) = 'new', 'undated post closed by age';

  -- A post that goes stale while it waits is closed on the next claim.
  update public.imported_posts
     set posted_at = now() - interval '73 hours', claimed_at = null
   where id = mid;
  assert not exists (select 1 from public.claim_import_posts(10) c where c.post_id = mid), 'stale post handed out';
  assert (select status from public.imported_posts where id = mid) = 'rejected', 'post that aged not closed';

  -- Still the edge function's alone.
  perform tests.login(admin_uid, admin => true);
  perform tests.fails('select * from public.claim_import_posts(1)', 'permission denied');
end $$;

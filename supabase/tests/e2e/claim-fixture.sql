-- The reviewer signs up through GoTrue. Grant the server-only role as an
-- operator would, then sign in again so GoTrue issues the updated JWT.
update auth.users
   set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
 where email = 'reviewer@example.com';

-- Import from a synthetic feed through the production importer. No fetching.
do $$
declare
  source uuid;
  post uuid;
begin
  insert into public.import_sources (kind, handle, title)
    values ('rss', 'https://example.com/local-test.xml', 'Test feed')
    returning id into source;
  insert into public.imported_posts (source_id, external_id, external_url, text_hash, raw_text)
    values (source, '1', 'https://example.com/jobs/1', md5('test vacancy'),
            'Sahro Logistics. Haydovchi kerak. Toshkent.')
    returning id into post;
  perform public.import_vacancy(post, jsonb_build_object(
    'company_name', 'Sahro Logistics', 'title', 'Haydovchi',
    'city', 'Toshkent', 'category', 'driver', 'salary_min', 4000000));
end $$;

-- Transaction-only fixtures. Storage rows below belong to the local stand-in,
-- not a live object store. Only the Edge function calls the real Storage API.
do $$
declare
  company uuid := tests.employer('privacy-boss@test.uz');
  boss uuid := tests.owner_of(company);
  candidate uuid := tests.user('privacy-01@test.uz','{"full_name":"Private candidate"}');
  other uuid := tests.user('privacy-02@test.uz');
  reviewer uuid := tests.user('privacy-admin@test.uz');
  vacancy uuid := tests.job(company, 'Yordamchi');
  scheduled uuid := tests.job(company, 'Tungi smena', 'draft');
  convo uuid;
  application uuid;
  sender_msg uuid;
  reply uuid;
  obj_count int;
  n int;
begin
  perform tests.login(candidate);
  convo := public.get_or_create_direct_conversation(boss);
  insert into public.messages(conversation_id,sender_id,content) values
    (convo,candidate,'Private text') returning id into sender_msg;
  perform tests.login(boss);
  insert into public.messages(conversation_id,sender_id,content) values
    (convo,boss,'Keep my reply') returning id into reply;
  perform tests.superuser();
  update public.jobs set contact_phone='+998901112233', show_phone_on_listing=true where id=vacancy;
  update public.jobs set publish_at=now()+interval '1 day' where id=scheduled;
  insert into public.applications(job_id,applicant_id) values (vacancy,candidate) returning id into application;
  insert into public.notifications(recipient_id,type,title,body,data)
    values (boss,'system','Candidate match','Private candidate',
            jsonb_build_object('event','screening_strong','application_id',application));
  insert into public.company_people(company_id,profile_id,name)
    values (company,candidate,'Private candidate'),(company,other,'Other');
  insert into public.email_deliveries(recipient_id,to_email,kind,subject,status)
    values (candidate,'privacy-01@test.uz','welcome','A','sent'),
           (other,'privacy-02@test.uz','welcome','B','sent');
  insert into public.telegram_links(profile_id,telegram_chat_id) values (candidate,'111');
  insert into public.telegram_job_drafts(chat_id,profile_id,source_text,vacancy)
    values ('111',null,'Pending draft','{}'),('222',candidate,'Linked draft','{}'),
           ('111',other,'Another account','{}'),('333',null,'Unlinked chat','{}');
  insert into storage.objects(bucket_id,name,owner_id) values
    ('avatars',candidate::text||'/me.png',candidate::text),
    ('certificates',candidate::text||'/nested/doc.pdf',null),
    ('intro-videos',candidate::text||'/clip.mp4',null),
    ('avatars',other::text||'/other.png',other::text),
    ('avatars',candidate::text||'-other/lookalike.png',null),
    ('company-media',company::text||'/logo.png',boss::text),
    ('chat-attachments',convo::text||'/mine/item',candidate::text),
    ('chat-attachments',convo::text||'/other/item',other::text),
    ('chat-attachments',convo::text||'/unknown',null);
  insert into storage.objects(bucket_id,name,owner)
    values ('chat-attachments',convo::text||'/legacy',candidate);
  insert into storage.objects(bucket_id,name)
    select 'resumes',candidate::text||'/nested/dir/cv-'||i||'.pdf' from generate_series(1,233) i;

  perform tests.anon();
  perform tests.fails(format('select * from public.account_storage_batch(%L)',candidate),'permission denied');
  perform tests.fails('select public.prune_account_deletion_log()','permission denied');
  perform tests.login(candidate);
  perform tests.fails(format('select * from public.account_storage_batch(%L)',candidate),'permission denied');
  perform tests.fails('select public.prune_account_deletion_log()','permission denied');
  perform tests.fails(format('select public.log_account_deletion(%L)',candidate),'permission denied');
  perform tests.superuser();
  perform set_config('role','service_role',true);
  perform public.log_account_deletion(candidate,'don''t save this','example','{"private":true}');
  assert (select count(*) from public.account_storage_batch(candidate))=100;
  perform tests.superuser();
  assert not exists(select from public.account_deletion_log where user_id=candidate);
  perform tests.fails(format('delete from auth.users where id=%L',candidate),'account_storage_cleanup_required');
  assert exists(select from auth.users where id=candidate);
  assert exists(select from public.applications where id=application);
  assert not exists(select from public.account_deletion_log where user_id=candidate);

  -- Emulate the Storage API in this isolated fixture. A shrinking set must
  -- be drained from the front. Never remove another participant's attachment.
  obj_count := 0;
  loop
    delete from storage.objects o using public.account_storage_batch(candidate) b
     where o.bucket_id=b.bucket_id and o.name=b.name;
    get diagnostics n=row_count;
    exit when n=0;
    obj_count := obj_count+n;
  end loop;
  assert obj_count=238, format('unexpected number of owned objects: %s',obj_count);
  assert (select count(*) from storage.objects where bucket_id='chat-attachments')=2;
  assert (select count(*) from storage.objects where bucket_id='avatars')=2;
  assert not exists(select from public.account_storage_batch(boss)), 'business media is a shared asset';

  delete from auth.users where id=candidate;
  assert not exists(select from public.profiles where id=candidate);
  assert not exists(select from public.applications where id=application);
  assert not exists(select from public.notifications
                     where data->>'message_id'=sender_msg::text or data->>'application_id'=application::text);
  assert not exists(select from public.messages where id=sender_msg);
  assert exists(select from public.messages where id=reply);
  assert (select applicants_count=0 from public.jobs where id=vacancy);
  assert (select count(*)=1 and bool_and(profile_id=other) from public.company_people where company_id=company);
  assert (select count(*)=1 and bool_and(recipient_id=other) from public.email_deliveries);
  assert (select count(*) from public.telegram_job_drafts)=2;
  assert not exists(select from public.telegram_job_drafts where source_text in ('Pending draft','Linked draft'));
  assert (select count(*)=1 and bool_and(reason is null and ip_hash is null and meta='{"event":"auth_deleted"}')
            from public.account_deletion_log where user_id=candidate);
  perform tests.login(candidate);
  assert not public.account_can_upload();
  perform tests.fails(format('insert into storage.objects(bucket_id,name) values (''avatars'',%L)',
    candidate::text||'/new.png'),'row-level security');

  perform tests.superuser();
  delete from auth.users where id=boss;
  assert (select owner_id is null from public.companies where id=company);
  assert (select posted_by is null and status='closed' and contact_phone is null and not show_phone_on_listing
            from public.jobs where id=vacancy);
  assert (select publish_at is null and status='closed' from public.jobs where id=scheduled);
  assert exists(select from storage.objects where bucket_id='company-media');

  -- Old log rows may include a reason, an IP derivative, or failed attempts.
  insert into public.account_deletion_log(user_id,deleted_at,reason,ip_hash,meta)
    values (other,now()-interval '31 days','legacy','legacy','{}'),
           (other,now()-interval '30 days',null,null,'{"event":"auth_deleted"}'),
           (other,now(),'old failed attempt',null,'{}');
  perform tests.login(other);
  assert not exists(select id from public.account_deletion_log);
  perform tests.login(reviewer,admin=>true);
  assert (select count(id) from public.account_deletion_log)=2;
  perform tests.fails('select reason from public.account_deletion_log','permission denied');
  perform tests.fails('select public.prune_account_deletion_log()','permission denied');
  perform tests.superuser();
  perform set_config('role','service_role',true);
  assert public.prune_account_deletion_log()=2;
  assert public.prune_account_deletion_log()=0;
  perform tests.superuser();
  assert (select count(*) from public.account_deletion_log)=3;
end $$;

-- Moderation/verification guards must not fight FK SET NULL when the actor
-- leaves. The result of the moderation itself must stay unchanged.
do $$
declare
  reviewer uuid := tests.user('privacy-moderator@test.uz');
  person uuid := tests.user('privacy-suspended@test.uz');
  company uuid := tests.employer('privacy-company@test.uz');
  vacancy uuid := tests.job(company);
begin
  perform set_config('app.moderating','1',true);
  perform set_config('app.granting_verification','1',true);
  update public.profiles set suspended_at=now(), suspended_by=reviewer,
    worker_verified_at=now(), worker_verified_by=reviewer where id=person;
  update public.companies set is_verified=true,verified_by=reviewer where id=company;
  update public.jobs set blocked_at=now(),blocked_by=reviewer where id=vacancy;
  perform set_config('app.moderating','0',true);
  perform set_config('app.granting_verification','0',true);
  delete from auth.users where id=reviewer;
  assert (select worker_verified_at is not null and worker_verified_by is null
            and suspended_at is not null and suspended_by is null from public.profiles where id=person);
  assert (select is_verified and verified_by is null from public.companies where id=company);
  assert (select blocked_at is not null and blocked_by is null from public.jobs where id=vacancy);
  assert current_setting('app.moderating')='0' and current_setting('app.granting_verification')='0';
end $$;

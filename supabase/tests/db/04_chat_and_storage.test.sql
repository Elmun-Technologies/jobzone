-- Chat is private to its two people, messages keep their provenance, and
-- storage only lets a person write under their own prefix.

do $$
declare
  company uuid := tests.employer('boss@test.uz', 'Koʻk Ombor');
  boss uuid := tests.owner_of(company);
  seeker uuid := tests.user('seeker@test.uz', '{"full_name":"Aziz Karimov"}');
  stranger uuid := tests.user('stranger@test.uz');
  convo uuid;
  again uuid;
  msg uuid;
begin
  ------------------------------------------------------------------- chat
  -- A guest cannot open a conversation; nobody can open one with themselves.
  perform tests.anon();
  perform tests.fails(format(
    $q$select public.get_or_create_direct_conversation(%L)$q$, boss));
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$select public.get_or_create_direct_conversation(%L)$q$, seeker), 'yourself');

  -- One thread per pair, whoever starts it.
  convo := public.get_or_create_direct_conversation(boss);
  again := public.get_or_create_direct_conversation(boss);
  assert convo = again, 'a second thread was opened for the same pair';
  perform tests.login(boss);
  assert public.start_direct_conversation(seeker) = convo,
    'the other side got a different thread';

  -- The seeker writes; the employer reads it and is notified.
  perform tests.login(seeker);
  insert into public.messages (conversation_id, sender_id, content)
  values (convo, seeker, 'Assalomu alaykum') returning id into msg;
  perform tests.login(boss);
  assert tests.count(format('select 1 from public.messages where id = %L', msg)) = 1,
    'a participant cannot read the message';
  perform tests.superuser();
  assert exists (
    select 1 from public.notifications
     where recipient_id = boss and type = 'message'
       and data ->> 'conversation_id' = convo::text
  ), 'the recipient was not notified of the message';
  assert not exists (
    select 1 from public.notifications where recipient_id = seeker and type = 'message'
  ), 'the sender was notified of their own message';

  -- Blank text is refused; nobody can speak as someone else.
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$insert into public.messages (conversation_id, sender_id, content)
       values (%L, %L, '   ')$q$, convo, seeker), 'message_content_empty');
  perform tests.fails(format(
    $q$insert into public.messages (conversation_id, sender_id, content)
       values (%L, %L, 'Men bossman')$q$, convo, boss));

  -- A stranger sees nothing, cannot write in, and cannot join.
  perform tests.login(stranger);
  assert tests.count(format('select 1 from public.conversations where id = %L', convo)) = 0,
    'a stranger can see the conversation';
  assert tests.count(format('select 1 from public.messages where conversation_id = %L', convo)) = 0,
    'a stranger can read the messages';
  perform tests.fails(format(
    $q$insert into public.messages (conversation_id, sender_id, content)
       values (%L, %L, 'Spam')$q$, convo, stranger));
  perform tests.fails(format(
    $q$insert into public.conversation_participants (conversation_id, profile_id)
       values (%L, %L)$q$, convo, stranger));

  -- The other participant cannot rewrite someone's message.
  perform tests.login(boss);
  update public.messages set content = 'Soxta' where id = msg;
  perform tests.superuser();
  assert (select content from public.messages where id = msg) = 'Assalomu alaykum',
    'one participant rewrote the other''s message';

  -- The sender cannot re-attribute their message.
  perform tests.login(seeker);
  perform tests.fails(format(
    $q$update public.messages set sender_id = %L where id = %L$q$, boss, msg));
  perform tests.superuser();
  assert (select sender_id from public.messages where id = msg) = seeker,
    'a message changed its sender';

  ---------------------------------------------------------------- storage
  -- Own prefix: yes. Someone else's: no.
  perform tests.login(seeker);
  insert into storage.objects (bucket_id, name, owner)
  values ('avatars', seeker || '/avatar.png', seeker);
  perform tests.fails(format(
    $q$insert into storage.objects (bucket_id, name, owner)
       values ('avatars', %L, %L)$q$, boss || '/avatar.png', seeker));
  insert into storage.objects (bucket_id, name, owner)
  values ('resumes', seeker || '/cv.pdf', seeker);

  -- A résumé file is private; an avatar is public.
  perform tests.login(stranger);
  assert tests.count(format(
    $q$select 1 from storage.objects where bucket_id = 'resumes' and name = %L$q$,
    seeker || '/cv.pdf')) = 0, 'a stranger can see someone''s résumé file';
  perform tests.anon();
  assert tests.count(format(
    $q$select 1 from storage.objects where bucket_id = 'avatars' and name = %L$q$,
    seeker || '/avatar.png')) = 1, 'a public avatar is not readable';

  -- Company media: only the company's owner writes under its id.
  perform tests.login(stranger);
  perform tests.fails(format(
    $q$insert into storage.objects (bucket_id, name, owner)
       values ('company-media', %L, %L)$q$, company || '/logo.png', stranger));
  perform tests.login(boss);
  insert into storage.objects (bucket_id, name, owner)
  values ('company-media', company || '/logo.png', boss);

  -- Chat attachments: participants of that conversation only.
  perform tests.login(stranger);
  perform tests.fails(format(
    $q$insert into storage.objects (bucket_id, name, owner)
       values ('chat-attachments', %L, %L)$q$, convo || '/x.jpg', stranger));
  perform tests.login(seeker);
  insert into storage.objects (bucket_id, name, owner)
  values ('chat-attachments', convo || '/photo.jpg', seeker);
  perform tests.login(stranger);
  assert tests.count(format(
    $q$select 1 from storage.objects where bucket_id = 'chat-attachments' and name = %L$q$,
    convo || '/photo.jpg')) = 0, 'a stranger can see a chat attachment';
  perform tests.login(boss);
  assert tests.count(format(
    $q$select 1 from storage.objects where bucket_id = 'chat-attachments' and name = %L$q$,
    convo || '/photo.jpg')) = 1, 'the other participant cannot see the attachment';
  perform tests.superuser();
end $$;

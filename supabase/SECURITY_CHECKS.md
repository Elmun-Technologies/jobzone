# Verification guard — manual SQL checks

The Flutter test suite runs against the offline mock and cannot exercise
Postgres RLS / triggers. Verification (migration `0016`) is security-sensitive —
a user must **never** be able to self-verify. Run these against a database with
the migrations applied (`supabase db reset`, or the live project via SQL editor)
to confirm the guard. Each `EXPECT` describes the required outcome.

## Companies — owner cannot self-verify
```sql
-- As a normal authenticated owner (not admin):
update public.companies set is_verified = true,
       verification_method = 'legal_entity'
 where id = '<my-company>';
select is_verified, verification_method from public.companies where id = '<my-company>';
-- EXPECT: is_verified = false, verification_method = null  (guard reverted them)
```

## Profiles — user cannot self-verify
```sql
update public.profiles
   set worker_verified_at = now(), phone_verified_at = now()
 where id = auth.uid();
select worker_verified_at, phone_verified_at from public.profiles where id = auth.uid();
-- EXPECT: both null  (guard reverted them)
```

## Admin grant works
```sql
-- With a JWT whose app_metadata.role = 'admin' (or service role + is_admin shim):
select public.admin_set_company_verification('<company>', 'legal_entity');
select is_verified, verified_by, verification_method
  from public.companies where id = '<company>';
-- EXPECT: is_verified = true, verified_by = admin uid, method = 'legal_entity'

select public.admin_set_company_verification('<company>', 'legal_entity'); -- as non-admin
-- EXPECT: ERROR 'admin only'
```

## Phone confirm is gated
```sql
select public.confirm_phone();   -- when auth.users.phone_confirmed_at IS NULL
-- EXPECT: ERROR 'phone not confirmed'
-- After Supabase Auth confirms the phone, confirm_phone() sets phone_verified_at.
```

## Projection
```sql
select phone_verified, worker_verified from public.profiles_public limit 1;
-- EXPECT: booleans, no raw timestamps exposed.
```

## Application insert guard (0088)

The web test suite exercises migration 0088 via PGlite, and
`scripts/test-withdrawal-concurrency.sh` (`pnpm --dir webapp test:db-concurrency`)
applies the full `0001`–`0093` migration chain on an isolated disposable local
PostgreSQL 15 cluster, including `anon` privilege lockdown and `authenticated`
RLS checks. Before deploying, also run against a deployed staging Supabase
instance (`pg_net`, Edge Functions, Auth/PostgREST, and both real web/Flutter
clients). Confirm:

- Direct API inserts (`anon` and `authenticated`) and both clients reject
  unauthenticated writes, forged `applicant_id`, closed/expired/blocked-job and
  blocked-company vacancies, missing required cover letters/answers, invalid
  choices and another user's résumé. A valid application and duplicate behavior
  still work. Test both boolean (mobile) and `yes`/`no` (web) answers.
- Change job requirements or close/block a vacancy while a form is open; the
  insert is rejected, the draft is retained, and the user can recover. Check the localized Flutter
  messages, refresh behavior, and résumé selection on a real device as well.
- Verify status-history and applicant-count triggers still run once for a valid
  insert. Existing applications are not retroactively revalidated.

The guard does not enforce the separate `allow_incomplete_resume` setting or
profile completeness. Review those semantics across both clients before adding
such enforcement. No migration has been applied to a remote project here.

## Withdrawal integrity (0089) & status notification guard (0090)

`scripts/test-withdrawal-concurrency.sh` (`pnpm --dir webapp test:db-concurrency`)
verifies two-connection row-lock serialization (`pg_blocking_pids`) across all
competing withdrawal and employer status transitions, status notification
filtering (`0090`), and symmetric advisory-lock serialization of 1:1 direct
conversation provisioning (`0091`), and concurrent `save_my_resume(jsonb)`
row-lock conflict detection + `get_applicant_resume(uuid)` execution (`0093`),
and concurrent open `content_reports` deduplication + cross-employer
`worker_reliability_summary` aggregation (`0094`), and parallel
first-free-vacancy serialization, wallet spend serialization, anti-bait-and-switch
order minting, Payme active-order uniqueness, and cross-gateway settlement
protection (`0095`), parallel `complete_telegram_link` one-time token
consumption + catch-all `telegram_channels` uniqueness + employer account
deletion orphan-vacancy closure (`0096`), parallel `register_my_device`
shared-phone FCM handoff + advisory-locked `invite_candidate` deduplication +
non-UUID Storage RLS safety (`0097`), and `auth.users` OTP `phone_confirmed_at`
sync + verified-phone anti-spoofing + multi-call `admin_broadcast` (`0098`),
against the full `0001`–`0098` migration set
in an isolated local PostgreSQL 15 instance (with `auth`/`storage`/`net`
SQL stubs). Before rollout, still test on a deployed staging Supabase project
with real applicant and employer JWTs, redeployed `notify-dispatch` Edge
Function notification dispatch, and both web and Flutter clients: confirm an
applicant can withdraw their own active application once, cannot withdraw
another user's or a hired/rejected application, receives no self-notifications
when applying or withdrawing, an employer cannot restore a withdrawn
application through either history insert or direct update, and simultaneous
direct-message starts between two users produce a single conversation thread.

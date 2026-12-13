-- 0120: take "team seats" out of the employer plans.
--
-- One company has one owner across the schema (RLS, definer RPCs, chat,
-- notifications), so several staff accounts per company is a separate,
-- security-wide change that was decided against for now. The Business and
-- Pro plans listed `team_seats` as "coming soon"; nobody may pay for it, so
-- the key leaves every plan. Re-adding it later is an admin edit plus the
-- clients' feature lists.

update public.subscription_plans
   set entitlements = entitlements - 'team_seats'
 where entitlements ? 'team_seats';

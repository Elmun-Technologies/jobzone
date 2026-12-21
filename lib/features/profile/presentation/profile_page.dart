import '../../hiring/journeys.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/enums/enums.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../employer/data/company_claims.dart';
import '../../employer/presentation/onboarding/company_claim_page.dart';
import '../../auth/application/device_logout.dart';
import '../../subscriptions/data/subscription_repository.dart';
import '../../subscriptions/presentation/resume_broadcast_sheet.dart';
import '../data/cv_repository.dart';
import '../data/profile_repository.dart';
import '../domain/profile_completion.dart';
import '../domain/user_profile.dart';
import 'widgets/become_employer_sheet.dart';

/// Profile tab — the account hub.
class ProfilePage extends ConsumerWidget {
  const ProfilePage({super.key});

  double _completion(UserProfile? p) => ProfileCompletion.ratio(p);

  Future<void> _logout(BuildContext context, WidgetRef ref) async {
    final l = context.l10n;
    final ok = await showModalBottomSheet<bool>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
      ),
      builder: (c) => Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.xl,
          AppSpacing.sm,
          AppSpacing.xl,
          AppSpacing.xl,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: c.colors.border,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: AppSpacing.xl),
            Text(
              l.logout,
              style: c.text.titleLarge?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              l.logoutConfirm,
              style: c.text.bodyMedium?.copyWith(color: c.colors.textSecondary),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.xl),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => Navigator.pop(c, false),
                    style: OutlinedButton.styleFrom(
                      shape: const StadiumBorder(),
                      padding: const EdgeInsets.symmetric(
                        vertical: AppSpacing.md,
                      ),
                      side: BorderSide(color: c.colors.border),
                    ),
                    child: Text(l.cancel, style: c.text.titleSmall),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: FilledButton(
                    onPressed: () => Navigator.pop(c, true),
                    style: FilledButton.styleFrom(
                      backgroundColor: c.colors.primary,
                      shape: const StadiumBorder(),
                      padding: const EdgeInsets.symmetric(
                        vertical: AppSpacing.md,
                      ),
                    ),
                    child: Text(
                      l.yesLogout,
                      style: c.text.titleSmall?.copyWith(
                        color: c.colors.onPrimary,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
    if (ok != true || !context.mounted) return;
    await signOutOnDevice(ref);
    if (context.mounted) context.go(Routes.welcome);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final profile = ref.watch(currentProfileProvider).asData?.value;
    final owner = ref.watch(currentUserIdProvider);
    final claim = ref.watch(latestCompanyClaimProvider).asData?.value;
    final plansOn = ref.watch(subscriptionsEnabledProvider);
    final myPlan = ref.watch(mySubscriptionProvider).value;
    final lang = switch (Localizations.localeOf(context).languageCode) {
      'ru' => l.langRussian,
      'en' => l.langEnglish,
      _ => l.langUzbek,
    };
    final seeking = switch (profile?.displaySeekingStatus) {
      SeekingStatus.activelyLooking => l.seekingActive,
      SeekingStatus.openToOffers => l.seekingOpen,
      SeekingStatus.notLooking => l.seekingNot,
      null => null,
    };

    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.xxl,
          ),
          children: [
            const JourneyLink(Journey.learn),
            _ProfileHeader(
              name: profile?.fullName ?? '—',
              completion: _completion(profile),
              onTap: () => context.push(Routes.yourProfile),
            ),
            const SizedBox(height: AppSpacing.lg),
            if (profile != null) ...[
              _OpenToWorkTile(
                key: ValueKey((owner, profile.isOpenToWork)),
                value: profile.isOpenToWork,
              ),
              const SizedBox(height: AppSpacing.md),
            ],
            if (_completion(profile) < 1.0) ...[
              _ProfileNudge(onTap: () => context.push(Routes.yourProfile)),
              const SizedBox(height: AppSpacing.md),
            ],
            JzGroup(
              children: [
                JzGroupTile(
                  icon: Icons.person_outline_rounded,
                  label: l.personalInformation,
                  onTap: () => context.push(Routes.accountPersonalInfo),
                ),
                JzGroupTile(
                  icon: Icons.description_outlined,
                  label: l.sectionResume,
                  onTap: () => context.push(Routes.resumeHome),
                ),
                JzGroupTile(
                  icon: Icons.assignment_outlined,
                  label: l.myApplications,
                  onTap: () => context.push(Routes.accountApplications),
                ),
                JzGroupTile(
                  icon: Icons.remove_red_eye_outlined,
                  label: l.jobSeekingStatus,
                  value: seeking,
                  onTap: () => context.push(Routes.accountSeekingStatus),
                ),
                JzGroupTile(
                  icon: Icons.insights_rounded,
                  label: l.analytics,
                  onTap: () => context.push(Routes.accountAnalytics),
                ),
                // Plans (0109): shown once the platform sells them.
                if (plansOn)
                  JzGroupTile(
                    icon: Icons.workspace_premium_outlined,
                    label: l.myPlanTitle,
                    value: myPlan?.isPaid ?? false ? myPlan!.name : l.planFree,
                    onTap: () => context.push(Routes.myPlan),
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            JzGroup(
              children: [
                JzGroupTile(
                  icon: Icons.bookmark_border_rounded,
                  label: l.savedSearches,
                  onTap: () => context.push(Routes.savedSearches),
                ),
                JzGroupTile(
                  icon: Icons.visibility_outlined,
                  label: l.resumeViewsTitle,
                  onTap: () => context.push(Routes.resumeViews),
                ),
                JzGroupTile(
                  icon: Icons.layers_outlined,
                  label: l.spCollectionsTitle,
                  onTap: () => context.push(Routes.collections),
                ),
                JzGroupTile(
                  icon: Icons.send_outlined,
                  label: l.spBroadcastTitle,
                  onTap: () => showResumeBroadcastSheet(context),
                ),
                JzGroupTile(
                  icon: Icons.verified_outlined,
                  label: l.spVerifyTitle,
                  onTap: () => context.push(Routes.verification),
                ),
                JzGroupTile(
                  icon: Icons.notifications_none_rounded,
                  label: l.subscriptions,
                  onTap: () => context.push(Routes.subscriptions),
                ),
                JzGroupTile(
                  icon: Icons.archive_outlined,
                  label: l.archivedJobsTitle,
                  onTap: () => context.push(Routes.accountArchived),
                ),
                JzGroupTile(
                  icon: Icons.send_outlined,
                  label: l.tgChTitle,
                  onTap: () => context.push(Routes.telegramChannels),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            JzGroup(
              children: [
                JzGroupTile(
                  icon: Icons.settings_outlined,
                  label: l.settings,
                  onTap: () => context.push(Routes.accountSettings),
                ),
                JzGroupTile(
                  icon: Icons.translate_rounded,
                  label: l.language,
                  value: lang,
                  onTap: () => context.push(Routes.accountLanguage),
                ),
                JzGroupTile(
                  icon: Icons.help_outline_rounded,
                  label: l.helpCenter,
                  onTap: () => context.push(Routes.accountHelp),
                ),
                JzGroupTile(
                  icon: Icons.lock_outline_rounded,
                  label: l.privacyPolicy,
                  onTap: () => context.push(Routes.accountPrivacy),
                ),
                JzGroupTile(
                  icon: Icons.person_add_alt_1_outlined,
                  label: l.inviteFriends,
                  onTap: () => context.push(Routes.accountInvite),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            // Hiring, not job hunting? An HR person who signed up as a seeker
            // turns the account into an employer one from here.
            JzGroup(
              children: [
                if (claim != null && claim.status != ClaimStatus.cancelled)
                  CompanyClaimTile(claim: claim)
                else
                  JzGroupTile(
                    icon: Icons.business_center_outlined,
                    label: l.becomeEmployerTile,
                    subtitle: l.becomeEmployerTileHint,
                    onTap: () => showBecomeEmployerSheet(context),
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            JzGroup(
              children: [
                JzGroupTile(
                  icon: Icons.logout_rounded,
                  label: l.logOut,
                  danger: true,
                  onTap: () => _logout(context, ref),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// The account header: an avatar tile, the name in large light type with a
/// "view profile" link under it, and the completeness ring in volt.
class _ProfileHeader extends StatelessWidget {
  const _ProfileHeader({
    required this.name,
    required this.completion,
    required this.onTap,
  });
  final String name;
  final double completion;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final initial = name.trim().isEmpty || name == '—'
        ? null
        : name.trim().characters.first.toUpperCase();
    return InkWell(
      borderRadius: BorderRadius.circular(AppRadius.xl),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
        child: Row(
          children: [
            Container(
              width: 64,
              height: 64,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: colors.surfaceVariant,
                borderRadius: BorderRadius.circular(AppRadius.lg),
              ),
              child: initial == null
                  ? Icon(
                      Icons.person_rounded,
                      color: colors.textSecondary,
                      size: 30,
                    )
                  : Text(
                      initial,
                      style: context.text.headlineMedium?.copyWith(
                        color: colors.textPrimary,
                      ),
                    ),
            ),
            const SizedBox(width: AppSpacing.lg),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    name,
                    style: context.text.headlineSmall,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 2),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Flexible(
                        child: Text(
                          context.l10n.viewProfile,
                          style: context.text.bodyMedium?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                      ),
                      Icon(
                        Icons.chevron_right_rounded,
                        size: 18,
                        color: colors.textSecondary,
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            SizedBox(
              width: 54,
              height: 54,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  SizedBox.expand(
                    child: CircularProgressIndicator(
                      value: completion,
                      strokeWidth: 3,
                      strokeCap: StrokeCap.round,
                      backgroundColor: colors.surfaceVariant,
                      valueColor: AlwaysStoppedAnimation(colors.accent),
                    ),
                  ),
                  Text(
                    '${(completion * 100).round()}%',
                    style: context.text.labelMedium?.copyWith(
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Prominent open-to-work visibility toggle (LinkedIn-style "hiring employers
/// can find you"). Persists `is_open_to_work` via cvRepository; optimistic with
/// rollback on failure. Keyed to the profile value so it resyncs on refresh.
class _OpenToWorkTile extends ConsumerStatefulWidget {
  const _OpenToWorkTile({super.key, required this.value});
  final bool value;

  @override
  ConsumerState<_OpenToWorkTile> createState() => _OpenToWorkTileState();
}

class _OpenToWorkTileState extends ConsumerState<_OpenToWorkTile> {
  late bool _on = widget.value;
  bool _busy = false;

  Future<void> _toggle(bool v) async {
    if (_busy) return;
    final owner = ref.read(currentUserIdProvider);
    final scope = ProviderScope.containerOf(context, listen: false);
    setState(() {
      _busy = true;
      _on = v;
    });
    try {
      await ref.read(cvRepositoryProvider).setOpenToWork(v);
      if (scope.read(currentUserIdProvider) != owner) return;
      scope.invalidate(currentProfileProvider);
      if (mounted) await scope.read(currentProfileProvider.future);
    } catch (e) {
      if (!mounted || ref.read(currentUserIdProvider) != owner) return;
      setState(() => _on = widget.value);
      showErrorSnack(context, localizedError(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.lg,
        vertical: AppSpacing.xs,
      ),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
      ),
      child: Row(
        children: [
          Icon(
            _on ? Icons.visibility_rounded : Icons.visibility_off_rounded,
            color: _on ? colors.accent : colors.textSecondary,
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l.openToWork,
                  style: context.text.bodyLarge?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Text(
                  l.openToWorkHint,
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          Switch(value: _on, onChanged: _busy ? null : _toggle),
        ],
      ),
    );
  }
}

/// Tappable "complete your profile" nudge shown while the profile is < 100%.
class _ProfileNudge extends StatelessWidget {
  const _ProfileNudge({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadius.xl),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          color: colors.accent.withValues(alpha: 0.10),
          borderRadius: BorderRadius.circular(AppRadius.xl),
        ),
        child: Row(
          children: [
            Icon(
              Icons.lightbulb_outline_rounded,
              color: colors.accent,
              size: 20,
            ),
            const SizedBox(width: AppSpacing.sm),
            Expanded(
              child: Text(l.profileNudge, style: context.text.bodySmall),
            ),
            Icon(
              Icons.chevron_right_rounded,
              color: colors.textSecondary,
              size: 20,
            ),
          ],
        ),
      ),
    );
  }
}

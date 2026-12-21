import '../../../hiring/journeys.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../data/applicants_repository.dart';
import '../../data/company_admin_repository.dart';
import '../../data/company_claims.dart';
import '../../data/employer_stats_provider.dart';
import '../../domain/employer_stats.dart';
import '../applicants/widgets/applicant_card.dart';
import '../onboarding/company_claim_page.dart';
import 'getting_started_card.dart';

/// Employer home: a greeting, hiring stat cards and recent applicants.
class EmployerDashboardPage extends ConsumerWidget {
  const EmployerDashboardPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final company = ref.watch(myCompanyProvider).value;
    final claim = company == null
        ? ref.watch(latestCompanyClaimProvider).asData?.value
        : null;
    final stats = ref.watch(employerStatsProvider);
    final recent = ref.watch(allApplicantsProvider);

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(employerStatsProvider);
            ref.invalidate(allApplicantsProvider);
            ref.invalidate(myCompanyProvider);
            ref.invalidate(latestCompanyClaimProvider);
            await Future.wait([
              ref.read(employerStatsProvider.future),
              ref.read(allApplicantsProvider.future),
            ]);
          },
          child: ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l.dashboardGreeting,
                          style: context.text.bodyMedium?.copyWith(
                            color: context.colors.textSecondary,
                          ),
                        ),
                        Text(
                          company?.name ?? l.navDashboard,
                          style: context.text.headlineMedium?.copyWith(
                            fontWeight: FontWeight.w300,
                            letterSpacing: -0.8,
                            height: 1.1,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.lg),
              if (company != null) const JourneyLink(Journey.employer),
              if (claim != null && claim.status != ClaimStatus.cancelled) ...[
                JzGroup(children: [CompanyClaimTile(claim: claim)]),
                const SizedBox(height: AppSpacing.md),
              ],
              stats.when(
                loading: () => const Padding(
                  padding: EdgeInsets.all(AppSpacing.xl),
                  child: JzLoader(),
                ),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(employerStatsProvider),
                ),
                data: (s) {
                  final showStart =
                      company != null &&
                      !GettingStartedCard.isComplete(
                        company,
                        hasPublished: s.publishedJobs > 0,
                      );
                  final dark = Theme.of(context).brightness == Brightness.dark;
                  final rate = s.totalApplicants > 0
                      ? ((s.interviews / s.totalApplicants) * 100)
                            .toStringAsFixed(1)
                      : null;
                  return Column(
                    children: [
                      if (showStart) ...[
                        GettingStartedCard(
                          company: company,
                          hasPublished: s.publishedJobs > 0,
                        ),
                        const SizedBox(height: AppSpacing.md),
                      ],
                      _StatGrid(stats: s),
                      const SizedBox(height: AppSpacing.md),
                      InkWell(
                        onTap: () => context.push(Routes.employerAnalytics),
                        borderRadius: BorderRadius.circular(AppRadius.xl),
                        child: Container(
                          padding: const EdgeInsets.all(AppSpacing.md),
                          decoration: BoxDecoration(
                            color: dark
                                ? context.colors.surface
                                : context.colors.primary.withValues(
                                    alpha: 0.06,
                                  ),
                            borderRadius: BorderRadius.circular(AppRadius.xl),
                            border: dark
                                ? null
                                : Border.all(
                                    color: context.colors.primary.withValues(
                                      alpha: 0.15,
                                    ),
                                  ),
                          ),
                          child: Row(
                            children: [
                              Icon(
                                Icons.insights_rounded,
                                color: dark
                                    ? context.colors.accent
                                    : context.colors.primary,
                                size: 28,
                              ),
                              const SizedBox(width: AppSpacing.md),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      l.hiringConversionTitle,
                                      style: context.text.bodyMedium?.copyWith(
                                        fontWeight: FontWeight.w700,
                                        color: context.colors.primary,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      rate != null
                                          ? l.hiringConversionBody(rate)
                                          : l.hiringConversionEmpty,
                                      style: context.text.bodySmall?.copyWith(
                                        color: context.colors.textSecondary,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${l.analyticsOpen} →',
                                      style: context.text.labelMedium?.copyWith(
                                        color: context.colors.primary,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
              const SizedBox(height: AppSpacing.xl),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      l.recentApplicants,
                      style: context.text.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  TextButton(
                    onPressed: () => context.push(Routes.employerApplicants),
                    child: Text(l.seeAll),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.sm),
              recent.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(allApplicantsProvider),
                ),
                data: (applicants) {
                  if (applicants.isEmpty) {
                    return Padding(
                      padding: const EdgeInsets.symmetric(
                        vertical: AppSpacing.xl,
                      ),
                      child: Text(
                        l.noApplicantsTitle,
                        textAlign: TextAlign.center,
                        style: context.text.bodyMedium?.copyWith(
                          color: context.colors.textSecondary,
                        ),
                      ),
                    );
                  }
                  return Column(
                    children: [
                      for (final a in applicants.take(5))
                        Padding(
                          padding: const EdgeInsets.only(bottom: AppSpacing.md),
                          child: ApplicantCard(
                            applicant: a,
                            showJob: true,
                            onTap: () => context.push(
                              Routes.employerApplicant(a.id),
                              extra: a,
                            ),
                          ),
                        ),
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StatGrid extends StatelessWidget {
  const _StatGrid({required this.stats});
  final EmployerStats stats;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final cards = [
      (l.statOpenJobs, stats.openJobs, Icons.work_outline_rounded),
      (l.statApplicants, stats.totalApplicants, Icons.people_outline_rounded),
      (l.statNew, stats.newApplicants, Icons.fiber_new_outlined),
      (l.statInterviews, stats.interviews, Icons.event_outlined),
    ];
    // A fixed row height (mainAxisExtent) instead of a width-derived aspect
    // ratio: the old childAspectRatio: 2.4 shrank the cell height on narrow
    // phones / under font scaling until the number + label column overflowed.
    return GridView(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        mainAxisSpacing: AppSpacing.md,
        crossAxisSpacing: AppSpacing.md,
        mainAxisExtent: 116,
      ),
      children: [
        // Cards cascade in; the numbers themselves count up (in _StatCard).
        for (final (i, (label, value, icon)) in cards.indexed)
          JzFadeSlideIn(
            delay: Duration(milliseconds: 70 * i),
            dy: 12,
            child: _StatCard(label: label, value: value, icon: icon),
          ),
      ],
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.label,
    required this.value,
    required this.icon,
  });
  final String label;
  final int value;
  final IconData icon;

  /// A raised tile: the icon in a small disc top-right, the figure big and
  /// light bottom-left (counting up), the label under it. No outline in the
  /// dark theme — the fill alone lifts it off the canvas.
  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        border: dark ? null : Border.all(color: colors.border),
      ),
      child: Stack(
        children: [
          Align(
            alignment: Alignment.topRight,
            child: Container(
              width: 36,
              height: 36,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: dark ? colors.surfaceVariant : colors.chipBackground,
                shape: BoxShape.circle,
              ),
              child: Icon(
                icon,
                color: dark ? colors.accent : colors.primary,
                size: 18,
              ),
            ),
          ),
          Align(
            alignment: Alignment.bottomLeft,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                JzCountUp(
                  value: value,
                  style: context.text.headlineMedium?.copyWith(
                    fontWeight: FontWeight.w300,
                    letterSpacing: -1,
                    height: 1.05,
                  ),
                ),
                Text(
                  label,
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

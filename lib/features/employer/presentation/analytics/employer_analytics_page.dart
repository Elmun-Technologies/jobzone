import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../core/utils/money.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../data/employer_plan_repository.dart';
import '../../domain/employer_analytics.dart';

/// Vacancy analytics (migration 0118): views, applications, interviews and
/// hires over 7 / 30 / 90 days, per vacancy and by day. Without the plan the
/// database refuses and the page shows the way to the employer plans.
class EmployerAnalyticsPage extends ConsumerStatefulWidget {
  const EmployerAnalyticsPage({super.key});

  @override
  ConsumerState<EmployerAnalyticsPage> createState() =>
      _EmployerAnalyticsPageState();
}

class _EmployerAnalyticsPageState extends ConsumerState<EmployerAnalyticsPage> {
  static const _periods = [7, 30, 90];
  int _days = 30;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final async = ref.watch(employerAnalyticsProvider(_days));
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.analyticsTitle),
            ),
            Expanded(
              child: async.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () =>
                      ref.invalidate(employerAnalyticsProvider(_days)),
                ),
                data: (a) => a == null
                    ? JzEmptyState(
                        icon: Icons.insights_rounded,
                        title: l.analyticsLockedTitle,
                        message: l.analyticsLockedBody,
                        action: TextButton(
                          onPressed: () => context.push(Routes.employerPlans),
                          child: Text(l.employerPlansCta),
                        ),
                      )
                    : _body(context, a),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _body(BuildContext context, EmployerAnalytics a) {
    final l = context.l10n;
    final colors = context.colors;
    final tiles = [
      (l.analyticsViews, a.views),
      (l.analyticsApplications, a.applications),
      (l.analyticsInterviews, a.interviews),
      (l.analyticsHired, a.hired),
    ];
    final peak = a.daily.fold<int>(
      1,
      (m, d) => d.views + d.applications > m ? d.views + d.applications : m,
    );

    return ListView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        AppSpacing.xl,
      ),
      children: [
        Text(
          l.analyticsSubtitle(_days),
          style: context.text.bodySmall?.copyWith(color: colors.textSecondary),
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.xs,
          runSpacing: AppSpacing.xs,
          children: [
            for (final p in _periods)
              ChoiceChip(
                label: Text(l.analyticsPeriod(p)),
                selected: p == _days,
                onSelected: (_) => setState(() => _days = p),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final (label, value) in tiles)
              ConstrainedBox(
                constraints: const BoxConstraints(minWidth: 130),
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  decoration: BoxDecoration(
                    color: colors.surface,
                    borderRadius: BorderRadius.circular(AppRadius.lg),
                    border: Border.all(color: colors.border),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        label,
                        style: context.text.bodySmall?.copyWith(
                          color: colors.textSecondary,
                        ),
                      ),
                      Text(
                        groupDigits(value),
                        style: context.text.titleLarge?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
        if (a.conversion != null) ...[
          const SizedBox(height: AppSpacing.sm),
          Text(
            l.analyticsConversion(a.conversion!.toString()),
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.lg),
        Semantics(
          label: l.analyticsTitle,
          child: Container(
            height: 120,
            padding: const EdgeInsets.all(AppSpacing.sm),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(AppRadius.lg),
              border: Border.all(color: colors.border),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                for (final d in a.daily)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 0.5),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Expanded(
                            flex: (d.applications * 100) ~/ peak + 1,
                            child: ColoredBox(color: colors.primary),
                          ),
                          Expanded(
                            flex: (d.views * 100) ~/ peak + 1,
                            child: ColoredBox(color: colors.border),
                          ),
                          Expanded(
                            flex:
                                (100 -
                                        ((d.applications + d.views) * 100) ~/
                                            peak)
                                    .clamp(0, 100) +
                                1,
                            child: const SizedBox.shrink(),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          l.analyticsViewsNote,
          style: context.text.labelSmall?.copyWith(color: colors.textSecondary),
        ),
        const SizedBox(height: AppSpacing.lg),
        Text(
          l.analyticsByJob,
          style: context.text.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        if (a.jobs.isEmpty)
          Text(
            l.analyticsEmpty,
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          )
        else
          for (final j in a.jobs)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: Container(
                padding: const EdgeInsets.all(AppSpacing.md),
                decoration: BoxDecoration(
                  color: colors.surface,
                  borderRadius: BorderRadius.circular(AppRadius.lg),
                  border: Border.all(color: colors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      j.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Wrap(
                      spacing: AppSpacing.md,
                      runSpacing: AppSpacing.xs,
                      children: [
                        _Figure(l.analyticsViews, j.views),
                        _Figure(l.analyticsApplications, j.applications),
                        _Figure(l.analyticsInterviews, j.interviews),
                        _Figure(l.analyticsHired, j.hired),
                      ],
                    ),
                  ],
                ),
              ),
            ),
      ],
    );
  }
}

class _Figure extends StatelessWidget {
  const _Figure(this.label, this.value);
  final String label;
  final int value;

  @override
  Widget build(BuildContext context) => Text.rich(
    TextSpan(
      children: [
        TextSpan(
          text: '${groupDigits(value)} ',
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        TextSpan(
          text: label,
          style: TextStyle(color: context.colors.textSecondary),
        ),
      ],
    ),
    style: context.text.bodySmall,
  );
}

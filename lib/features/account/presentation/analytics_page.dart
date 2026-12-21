import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../core/utils/money.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/enums/enums.dart';
import '../../applications/presentation/util/status_label.dart';
import '../data/candidate_analytics.dart';
import '../domain/application_activity.dart';

class AnalyticsPage extends ConsumerWidget {
  const AnalyticsPage({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    try {
      await Future.wait<Object>([
        ref.refresh(candidateActivityProvider.future),
        ref.refresh(candidateViewCountProvider.future),
      ]);
    } catch (_) {
      // Each section surfaces its own error and can be retried independently.
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final activity = ref.watch(candidateActivityProvider);
    final views = ref.watch(candidateViewCountProvider);
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.analytics),
            ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => _refresh(ref),
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.lg,
                    0,
                    AppSpacing.lg,
                    AppSpacing.xl,
                  ),
                  children: [
                    views.when(
                      loading: () => const JzLoader(),
                      error: (_, _) => JzErrorState(
                        title: l.analyticsResumeViews,
                        message: l.errUnknown,
                        onRetry: () =>
                            ref.invalidate(candidateViewCountProvider),
                      ),
                      data: (count) => JzGroup(
                        children: [
                          JzGroupTile(
                            icon: Icons.visibility_outlined,
                            label: l.analyticsResumeViews,
                            subtitle: l.resumeViewsSubtitle,
                            value: groupDigits(count),
                            onTap: () => context.push(Routes.resumeViews),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.xl),
                    activity.when(
                      loading: () => const JzLoader(),
                      error: (_, _) => JzErrorState(
                        title: l.analyticsSent,
                        message: l.errUnknown,
                        onRetry: () =>
                            ref.invalidate(candidateActivityProvider),
                      ),
                      data: (rows) => rows.isEmpty
                          ? JzEmptyState(
                              icon: Icons.assignment_outlined,
                              title: l.noApplicationsTitle,
                              message: l.noApplicationsBody,
                            )
                          : _Applications(activity: rows),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Applications extends StatefulWidget {
  const _Applications({required this.activity});

  final List<ApplicationActivity> activity;

  @override
  State<_Applications> createState() => _ApplicationsState();
}

class _ApplicationsState extends State<_Applications> {
  int? _days;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final counts = applicationCounts(
      widget.activity,
      now: DateTime.now(),
      days: _days,
    );
    final total = counts.values.fold<int>(0, (sum, n) => sum + n);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(l.analyticsSent, style: context.text.titleMedium),
            ),
            Text(groupDigits(total), style: context.text.headlineSmall),
          ],
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          children: [
            for (final days in const [null, 7, 30, 90])
              ChoiceChip(
                label: Text(
                  days == null ? l.analyticsAllTime : l.analyticsPeriod(days),
                ),
                selected: days == _days,
                onSelected: (_) => setState(() => _days = days),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        if (total == 0)
          Text(l.analyticsEmpty)
        else ...[
          Text(
            l.analyticsStatusBreakdown,
            style: context.text.bodySmall?.copyWith(
              color: context.colors.textSecondary,
            ),
          ),
          for (final status in ApplicationStatus.values)
            if (counts[status] case final count?)
              _StatusBar(status: status, count: count, total: total),
        ],
        const SizedBox(height: AppSpacing.md),
        TextButton(
          onPressed: () => context.push(Routes.accountApplications),
          child: Text(l.myApplications),
        ),
      ],
    );
  }
}

class _StatusBar extends StatelessWidget {
  const _StatusBar({
    required this.status,
    required this.count,
    required this.total,
  });

  final ApplicationStatus status;
  final int count;
  final int total;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.lg),
      child: Column(
        children: [
          MergeSemantics(
            child: Row(
              children: [
                Expanded(child: Text(applicationStatusLabel(context, status))),
                Text(groupDigits(count)),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          ExcludeSemantics(
            child: LinearProgressIndicator(
              value: count / total,
              color: applicationStatusColor(context, status),
              backgroundColor: context.colors.border,
              borderRadius: BorderRadius.circular(AppRadius.pill),
              minHeight: AppSpacing.sm,
            ),
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../core/config/env.dart';
import '../../../../core/feedback/app_feedback.dart';
import '../../../../core/utils/figures.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../jobs/domain/job.dart';
import '../../../jobs/presentation/util/job_labels.dart';
import '../../../monetization/data/monetization_repository.dart';
import '../../../monetization/domain/listing_upgrade.dart';
import '../../../subscriptions/data/subscription_repository.dart';
import '../../data/employer_jobs_repository.dart';
import '../../data/employer_plan_repository.dart';
import '../../data/wallet_repository.dart';
import '../../domain/candidate_hunt.dart';
import '../../domain/employer_analytics.dart';
import '../../domain/publish_gate.dart';
import 'listing_payment_page.dart';

/// The employer's posted jobs, filterable by lifecycle status, with create /
/// edit / close / reopen actions.
class MyJobsPage extends ConsumerStatefulWidget {
  const MyJobsPage({super.key});

  @override
  ConsumerState<MyJobsPage> createState() => _MyJobsPageState();
}

class _MyJobsPageState extends ConsumerState<MyJobsPage> {
  /// null = all; otherwise 'open' / 'draft' / 'closed'.
  String? _status;
  final _publishing = <String>{};

  Future<void> _setStatus(Job job, String status) async {
    try {
      final changed = await ref
          .read(employerJobsRepositoryProvider)
          .setStatus(job.id, status);
      if (!mounted) return;
      ref.invalidate(myJobsProvider);
      if (!changed) {
        showSuccessSnack(context, context.l10n.journeyReview);
        return;
      }
      if (status == 'open') {
        AppFeedback.confirmed();
        showSuccessSnack(context, context.l10n.payPublishedTitle);
      } else {
        AppFeedback.select();
      }
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    }
  }

  /// Lights up an open vacancy with the plan's Brend / Premium look (0118).
  Future<void> _highlight(Job job) async {
    final l = context.l10n;
    try {
      final res = await ref
          .read(employerPlanRepositoryProvider)
          .highlight(job.id);
      if (!mounted) return;
      switch (res) {
        case HighlightDone(:final kind):
          ref.invalidate(myJobsProvider);
          showSuccessSnack(
            context,
            kind == 'premium'
                ? l.jobHighlightDonePremium
                : l.jobHighlightDoneBrand,
          );
        case HighlightLimit(:final limit):
          showInfoSnack(context, l.jobHighlightLimit(limit));
          context.push(Routes.employerPlans);
        case HighlightLocked():
          showInfoSnack(context, l.jobHighlightLocked);
          context.push(Routes.employerPlans);
      }
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    }
  }

  /// Publishing a draft runs the SAME charge gate as a fresh post — so "save
  /// draft, then publish from the list" can't bypass the first-free/then-paid
  /// rule. First-time (or offline) publishes directly; otherwise the draft goes
  /// through the tier picker + Payme/Click, which publishes it on payment.
  Future<void> _publishDraft(Job job) async {
    if (!_publishing.add(job.id)) return;
    final repo = ref.read(employerJobsRepositoryProvider);
    try {
      // Re-opening a job that has already been on the market is free — the DB
      // guard exempts it via first_published_at (0066), so sending the
      // employer to the checkout here would charge them for it twice.
      final charged =
          Env.hasSupabase &&
          isChargeableMarketEntry(
            wantsToGoLive: true,
            isEdit: true,
            firstPublishedAt: job.firstPublishedAt,
            currentStatus: job.status,
          ) &&
          await repo.listingPaymentDue();
      // This button says "publish", so it means now — the free branch below has
      // always taken a scheduled draft straight live. Drop a schedule the draft
      // still carries before charging for it, or 0076 would hold the paid
      // vacancy back until a date the employer has just decided against.
      final publishAt = job.publishAt;
      if (charged && publishAt != null && publishAt.isAfter(DateTime.now())) {
        await repo.updateJob(job.copyWith(publishAt: null));
      }
      if (!mounted) return;
      if (charged) {
        await Navigator.of(context).push<bool>(
          MaterialPageRoute(
            builder: (_) =>
                ListingPaymentPage(jobId: job.id, jobTitle: job.title),
          ),
        );
        if (mounted) ref.invalidate(myJobsProvider);
      } else {
        await _setStatus(job, 'open');
      }
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    } finally {
      _publishing.remove(job.id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final async = ref.watch(myJobsProvider(_status));
    final plansOn = ref.watch(subscriptionsEnabledProvider);
    final paidListings =
        ref.watch(listingPaymentRequiredProvider).value == true;
    final catalog = paidListings
        ? ref.watch(promotionProductsProvider).value
        : null;
    final balance = paidListings && !Env.hasPaymentGateway
        ? ref.watch(walletProvider).value?.balanceUzs ?? 0
        : 0;
    final filters = <String?, String>{
      null: l.myJobsAll,
      'open': l.jobOpen,
      'draft': l.jobDraft,
      'closed': l.jobClosed,
    };

    return Scaffold(
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push(Routes.employerPostJob),
        backgroundColor: colors.primary,
        foregroundColor: context.colors.onPrimary,
        icon: const Icon(Icons.add_rounded),
        label: Text(l.postJobCta),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Row(
                children: [
                  const SizedBox(width: 48),
                  Expanded(
                    child: Center(
                      child: Text(l.navMyJobs, style: context.text.titleLarge),
                    ),
                  ),
                  IconButton(
                    tooltip: l.jobStatusLegendTitle,
                    icon: const Icon(Icons.info_outline_rounded),
                    onPressed: () => showJobStatusLegend(context),
                  ),
                ],
              ),
            ),
            SizedBox(
              height: 40,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                children: [
                  for (final e in filters.entries)
                    Padding(
                      padding: const EdgeInsets.only(right: AppSpacing.sm),
                      child: _FilterChip(
                        label: e.value,
                        selected: _status == e.key,
                        onTap: () => setState(() => _status = e.key),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Expanded(
              child: async.when(
                loading: () => const JobListSkeleton(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(myJobsProvider(_status)),
                ),
                data: (jobs) {
                  if (jobs.isEmpty) {
                    return JzEmptyState(
                      icon: Icons.work_outline_rounded,
                      title: l.noJobsTitle,
                      message: l.noJobsBody,
                    );
                  }
                  return RefreshIndicator(
                    onRefresh: () {
                      ref.invalidate(listingPaymentRequiredProvider);
                      if (paidListings) {
                        ref.invalidate(promotionProductsProvider);
                        ref.invalidate(walletProvider);
                      }
                      return ref.refresh(myJobsProvider(_status).future);
                    },
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.lg,
                        0,
                        AppSpacing.lg,
                        96,
                      ),
                      itemCount: jobs.length,
                      separatorBuilder: (_, _) =>
                          const SizedBox(height: AppSpacing.md),
                      itemBuilder: (context, i) {
                        final job = jobs[i];
                        final upgrades = listingUpgrades(
                          job: job,
                          catalog: catalog ?? const [],
                          hasGateway: Env.hasPaymentGateway,
                          walletBalance: balance,
                        );
                        return _MyJobCard(
                          onPromote: upgrades.isEmpty
                              ? null
                              : () => Navigator.of(context).push<bool>(
                                  MaterialPageRoute(
                                    builder: (_) => ListingPaymentPage.upgrade(
                                      jobId: job.id,
                                      jobTitle: job.title,
                                      upgrades: upgrades,
                                    ),
                                  ),
                                ),
                          job: job,
                          onTap: () => context.push(
                            Routes.employerJobApplicants(job.id),
                            extra: job,
                          ),
                          onEdit: () => context.push(
                            Routes.employerEditJob(job.id),
                            extra: job,
                          ),
                          onClose: () => _setStatus(job, 'closed'),
                          onReopen: () => _setStatus(job, 'open'),
                          onHighlight:
                              plansOn &&
                                  job.status == 'open' &&
                                  !(job.isBoosted && job.boostKind == 'premium')
                              ? () => _highlight(job)
                              : null,
                          onPublish: () => _publishDraft(job),
                          onDuplicate: () => context.push(
                            Routes.employerDuplicateJob(job.id),
                            extra: job,
                          ),
                        );
                      },
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        decoration: BoxDecoration(
          color: selected ? colors.primary : colors.surfaceVariant,
          borderRadius: BorderRadius.circular(AppRadius.xl),
        ),
        child: Text(
          label,
          style: context.text.labelMedium?.copyWith(
            color: selected ? context.colors.onPrimary : colors.textSecondary,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}

class _MyJobCard extends StatelessWidget {
  const _MyJobCard({
    required this.job,
    required this.onTap,
    required this.onEdit,
    required this.onClose,
    required this.onReopen,
    this.onHighlight,
    this.onPromote,
    required this.onPublish,
    required this.onDuplicate,
  });

  final Job job;
  final VoidCallback onTap;
  final VoidCallback onEdit;
  final VoidCallback onClose;
  final VoidCallback onReopen;
  final VoidCallback onPublish;
  final VoidCallback onDuplicate;

  /// Null when the plan's highlight does not apply to this vacancy.
  final VoidCallback? onHighlight;
  final VoidCallback? onPromote;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final tags = [
      ?jobTypeLabel(context, job.jobType),
      // On-site is the default; only remote/hybrid earns a chip.
      if (job.workingModel != 'onsite')
        ?workingModelLabel(context, job.workingModel),
      ?experienceLabel(context, job.experienceLevel),
    ];
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          color: colors.surface,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(color: colors.cardBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Status (and TOP) under the title rather than beside it:
                // in a row with the menu they squeezed the title to a word
                // and ran off a small phone in Russian at large text.
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        job.title,
                        style: context.text.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Wrap(
                        spacing: AppSpacing.xs,
                        runSpacing: AppSpacing.xs,
                        children: [
                          if (job.reviewPending)
                            Text(
                              job.reviewDeclined
                                  ? l.journeyChanges
                                  : l.journeyReview,
                            )
                          else
                            _StatusChip(status: job.status),
                          if (job.isBoosted)
                            JzTopBadge(
                              label: switch (job.boostKind) {
                                'brand' => l.tierBrandName,
                                'premium' => l.tierPremiumName,
                                _ => 'TOP',
                              },
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                PopupMenuButton<String>(
                  onSelected: (v) => switch (v) {
                    'edit' => onEdit(),
                    'duplicate' => onDuplicate(),
                    'close' => onClose(),
                    'reopen' => onReopen(),
                    'publish' => onPublish(),
                    'highlight' => onHighlight?.call(),
                    'promote' => onPromote?.call(),
                    _ => null,
                  },
                  itemBuilder: (_) => [
                    // A draft's primary action is publishing it (through the
                    // first-free / then-pay-per-listing gate).
                    if (job.status == 'draft' && !job.reviewPending)
                      PopupMenuItem(
                        value: 'publish',
                        child: Text(l.publishJob),
                      ),
                    // A blocked vacancy is the moderator's call: it can be
                    // copied into a new one, not edited or closed.
                    if (job.status != 'blocked')
                      PopupMenuItem(
                        value: 'edit',
                        child: Text(l.jobEditAction),
                      ),
                    if (onPromote != null)
                      PopupMenuItem(
                        value: 'promote',
                        child: Text(l.promoteCta),
                      ),
                    if (onHighlight != null)
                      PopupMenuItem(
                        value: 'highlight',
                        child: Text(l.jobHighlightAction),
                      ),
                    PopupMenuItem(
                      value: 'duplicate',
                      child: Text(l.jobDuplicateAction),
                    ),
                    if (job.status == 'closed')
                      PopupMenuItem(
                        value: 'reopen',
                        child: Text(l.jobReopenAction),
                      )
                    else if (job.status != 'draft' && job.status != 'blocked')
                      PopupMenuItem(
                        value: 'close',
                        child: Text(l.jobCloseAction),
                      ),
                  ],
                  icon: Icon(
                    Icons.more_vert_rounded,
                    color: colors.textSecondary,
                  ),
                ),
              ],
            ),
            if (tags.isNotEmpty)
              Wrap(
                spacing: AppSpacing.sm,
                runSpacing: AppSpacing.xs,
                children: [for (final t in tags) _Tag(t)],
              ),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
              child: Divider(color: colors.border, height: 1),
            ),
            Row(
              children: [
                Icon(
                  Icons.people_alt_outlined,
                  size: 16,
                  color: colors.primary,
                ),
                const SizedBox(width: AppSpacing.xs),
                Text(
                  '${job.applicantsCount} ${l.applicants}',
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                // Takes the rest of the line and wraps to a second one: a
                // full range beside the count ran off a small phone.
                Expanded(
                  child: job.salaryText == null
                      ? const SizedBox.shrink()
                      : Text(
                          keepFiguresTogether(job.salaryText!),
                          textAlign: TextAlign.end,
                          maxLines: 2,
                          style: context.text.titleSmall?.copyWith(
                            color: colors.primary,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                ),
              ],
            ),
            if (canFindCandidates(job)) ...[
              const SizedBox(height: AppSpacing.md),
              OutlinedButton.icon(
                onPressed: () =>
                    context.push(Routes.employerJobMatches(job.id)),
                icon: const Icon(Icons.person_search_outlined),
                label: Text(l.huntTitle, textAlign: TextAlign.center),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.status});
  final String status;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final (label, color) = switch (status) {
      'draft' => (l.jobDraft, colors.textSecondary),
      'closed' => (l.jobClosed, colors.warning),
      // Hidden by moderation (0039): never shown as open.
      'blocked' => (l.jobBlocked, colors.danger),
      _ => (l.jobOpen, colors.success),
    };
    return Container(
      margin: const EdgeInsets.only(right: AppSpacing.xs),
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: 4,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        label,
        style: context.text.labelSmall?.copyWith(
          color: color,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _Tag extends StatelessWidget {
  const _Tag(this.label);
  final String label;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: 6,
      ),
      decoration: BoxDecoration(
        color: colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        label,
        style: context.text.labelSmall?.copyWith(color: colors.textPrimary),
      ),
    );
  }
}

/// What each vacancy status means, in the order a vacancy moves through
/// them. Opened from the info button on My jobs.
Future<void> showJobStatusLegend(BuildContext context) {
  final l = context.l10n;
  final colors = context.colors;
  final rows = [
    ('open', l.jobStatusHelpOpen),
    ('draft', l.jobStatusHelpDraft),
    ('closed', l.jobStatusHelpClosed),
    ('blocked', l.jobStatusHelpBlocked),
  ];
  return showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    isScrollControlled: true,
    builder: (ctx) => SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          0,
          AppSpacing.lg,
          AppSpacing.lg,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(l.jobStatusLegendTitle, style: context.text.titleMedium),
            const SizedBox(height: AppSpacing.md),
            for (final (status, help) in rows)
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.md),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _StatusChip(status: status),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      help,
                      style: context.text.bodyMedium?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    ),
  );
}

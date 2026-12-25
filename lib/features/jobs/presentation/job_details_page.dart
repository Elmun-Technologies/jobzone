import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../applications/application/applications_controller.dart';
import '../../employer/data/employer_plan_repository.dart';
import '../../employer/presentation/onboarding/company_claim_offer.dart';
import '../../reviews/presentation/widgets/company_reviews_view.dart';
import '../application/jobs_providers.dart';
import '../domain/job.dart';
import '../domain/job_source.dart';
import 'util/job_labels.dart';
import 'widgets/job_about_tab.dart';
import 'widgets/job_detail_header.dart';
import 'widgets/job_route_state.dart';
import 'widgets/job_source_actions.dart';

class JobDetailsPage extends ConsumerWidget {
  const JobDetailsPage({super.key, required this.jobId});

  final String jobId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final jobAsync = ref.watch(jobByIdProvider(jobId));
    return Scaffold(
      body: jobAsync.when(
        loading: () => const DetailPageSkeleton(),
        error: (_, _) => JobRouteState(
          onRetry: () => ref.invalidate(jobByIdProvider(jobId)),
        ),
        data: (job) => job == null || job.isClosed
            ? const JobRouteState()
            : _JobDetail(job: job),
      ),
    );
  }
}

class _JobDetail extends ConsumerWidget {
  const _JobDetail({required this.job, this.preview = false});
  final bool preview;
  final Job job;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Counts the view once while the page is open (employer analytics, 0118).
    if (!preview && job.status == 'open') {
      ref.watch(jobViewLoggerProvider(job.id));
    }
    // The page starts below the status bar (filled in the header's colour),
    // so the pinned tab bar never slides under the clock.
    final topPad = MediaQuery.of(context).padding.top;
    return ColoredBox(
      color: context.colors.background,
      child: Padding(
        padding: EdgeInsets.only(top: topPad),
        child: MediaQuery.removePadding(
          context: context,
          removeTop: true,
          child: _tabs(context),
        ),
      ),
    );
  }

  Widget _tabs(BuildContext context) {
    final l = context.l10n;
    // The header and the fact cards scroll away with the content and the
    // tab bar pins: as a fixed Column above an Expanded TabBarView they left
    // a small phone with large text a few pixels for the tab itself.
    return DefaultTabController(
      // Unpublished previews have no public company or review destinations.
      length: preview ? 1 : 3,
      child: Column(
        children: [
          Expanded(
            child: NestedScrollView(
              headerSliverBuilder: (context, _) => [
                SliverToBoxAdapter(
                  child: Column(
                    children: [
                      JobDetailHeader(job: job, preview: preview),
                      JobFacts(job: job),
                      const SizedBox(height: AppSpacing.sm),
                    ],
                  ),
                ),
                SliverPersistentHeader(
                  pinned: true,
                  delegate: _PinnedTabBar(
                    TabBar(
                      tabs: [
                        Tab(text: l.tabAbout),
                        if (!preview) Tab(text: l.tabCompany),
                        if (!preview) Tab(text: l.tabReviews),
                      ],
                    ),
                    color: Theme.of(context).scaffoldBackgroundColor,
                  ),
                ),
              ],
              body: TabBarView(
                children: [
                  JobAboutTab(job: job, preview: preview),
                  if (!preview) _CompanyTab(job: job),
                  if (!preview)
                    CompanyReviewsView(
                      companyId: job.companyId,
                      companyName: job.companyName,
                    ),
                ],
              ),
            ),
          ),
          // The apply bar rises from the bottom after the content settles —
          // draws the eye to the primary action without blocking reading.
          if (!preview)
            JzFadeSlideIn(
              delay: const Duration(milliseconds: 200),
              dy: 24,
              child: _ApplyBar(job: job),
            ),
        ],
      ),
    );
  }
}

/// Keeps the tab bar on screen once the header has scrolled away.
class _PinnedTabBar extends SliverPersistentHeaderDelegate {
  _PinnedTabBar(this.tabBar, {required this.color});
  final TabBar tabBar;
  final Color color;

  @override
  double get minExtent => tabBar.preferredSize.height;
  @override
  double get maxExtent => tabBar.preferredSize.height;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlaps) =>
      ColoredBox(color: color, child: tabBar);

  @override
  bool shouldRebuild(_PinnedTabBar old) =>
      old.tabBar != tabBar || old.color != color;
}

class _CompanyTab extends StatelessWidget {
  const _CompanyTab({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.lg),
      children: [
        Row(
          children: [
            Flexible(
              child: Text(
                employerLabel(context, job),
                style: context.text.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            if (job.companyVerified) ...[
              const SizedBox(width: AppSpacing.xs),
              Icon(Icons.verified_rounded, size: 18, color: colors.primary),
            ],
          ],
        ),
        if (job.locationText.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.xs),
          Text(
            job.locationText,
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.lg),
        OutlinedButton.icon(
          onPressed: () => context.push(Routes.companyDetails(job.companyId)),
          icon: const Icon(Icons.business_rounded),
          label: Text(l.viewCompany),
        ),
        if (job.isImported) ...[
          const SizedBox(height: AppSpacing.lg),
          CompanyClaimOffer(companyId: job.companyId, onVacancy: true),
        ],
      ],
    );
  }
}

/// Sticky footer: the salary (the decision the seeker is making) above a
/// full-width apply CTA. A top border + shadow separate it from the scrolling
/// content.
class _ApplyBar extends ConsumerWidget {
  const _ApplyBar({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    // An imported vacancy takes no applications: calling or writing to the
    // employer is the way to apply, so both stand where "apply" would.
    final (:phone, telegram: contact) = importedJobContacts(job);
    // Leave no sticky footer when there is no direct contact at all.
    if (job.isImported && contact == null && phone == null) {
      return const SizedBox.shrink();
    }
    final application = job.isImported
        ? null
        : ref.watch(applicationForJobProvider(job.id));
    final salary = job.salaryText;
    final period = salaryPeriodLabel(context, job.salaryPeriod);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surface,
        border: Border(top: BorderSide(color: colors.border)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 12,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (salary != null && salary.isNotEmpty) ...[
                Row(
                  children: [
                    Text(
                      l.salaryLabel,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                    const Spacer(),
                    Flexible(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerRight,
                        child: RichText(
                          maxLines: 1,
                          text: TextSpan(
                            text: salary,
                            style: context.text.titleMedium?.copyWith(
                              color: colors.textPrimary,
                              fontWeight: FontWeight.w800,
                            ),
                            children: [
                              if (period != null)
                                TextSpan(
                                  text: ' $period',
                                  style: context.text.bodySmall?.copyWith(
                                    color: colors.textSecondary,
                                    fontWeight: FontWeight.w400,
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.sm),
              ],
              if (phone != null) EmployerCallButton(phone: phone),
              if (phone != null && contact != null)
                const SizedBox(height: AppSpacing.sm),
              if (contact != null)
                EmployerTelegramButton(
                  contact: contact,
                  secondary: phone != null,
                ),
              if (!job.isImported)
                JzPrimaryButton(
                  label: application != null
                      ? l.applicationStatusTitle
                      : l.applyForJob,
                  onPressed: application != null
                      ? () => context.push(
                          Routes.applicationStatus(application.id),
                          extra: application,
                        )
                      : () => context.push(Routes.applyJob(job.id)),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Full-screen read-only preview of a [Job] used by the employer post-job form
/// ("Oldindan ko'rish" / Preview). Wraps [_JobDetail] with a dismiss button.
class JobPreviewPage extends StatelessWidget {
  const JobPreviewPage({super.key, required this.job});

  final Job job;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: _JobDetail(job: job, preview: true),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: OutlinedButton(
            onPressed: () => Navigator.of(context).pop(),
            style: OutlinedButton.styleFrom(
              shape: const StadiumBorder(),
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
            ),
            child: Text(context.l10n.closePreview),
          ),
        ),
      ),
    );
  }
}

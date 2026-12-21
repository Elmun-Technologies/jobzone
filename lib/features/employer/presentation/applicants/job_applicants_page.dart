import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/enums/enums.dart';
import '../../../ai_screening/data/ai_screening_repository.dart';
import '../../data/applicants_repository.dart';
import '../../domain/applicant_filters.dart';
import 'widgets/applicant_card.dart';
import 'widgets/applicant_plan_filters.dart';
import 'widgets/applicant_sort_bar.dart';

/// Applicants for a single job posting.
class JobApplicantsPage extends ConsumerStatefulWidget {
  const JobApplicantsPage({
    super.key,
    required this.jobId,
    this.jobTitle,
    this.offerMatches = false,
  });

  final String jobId;
  final String? jobTitle;
  final bool offerMatches;

  @override
  ConsumerState<JobApplicantsPage> createState() => _JobApplicantsPageState();
}

class _JobApplicantsPageState extends ConsumerState<JobApplicantsPage> {
  ApplicantSort _sort = ApplicantSort.newest;
  ApplicationStatus? _statusFilter;
  Set<ApplicantFilter> _filters = const {};
  bool _screeningSort = false;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final async = ref.watch(jobApplicantsProvider(widget.jobId));
    // Null while loading or when the plan has no filters (locked chips).
    final facets = ref.watch(jobApplicantFacetsProvider(widget.jobId)).value;
    // The AI screening entry appears only while the service is on (0121).
    final screeningOn =
        ref.watch(screeningQuotaProvider).value?.enabled ?? false;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(
                title: widget.jobTitle ?? l.navApplicants,
                actions: [
                  if (widget.offerMatches)
                    Tooltip(
                      message: l.huntTitle,
                      child: JzCircleButton(
                        icon: Icons.person_search_outlined,
                        semanticLabel: l.huntTitle,
                        onTap: () => context.push(
                          Routes.employerJobMatches(widget.jobId),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            if (screeningOn)
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.md,
                ),
                child: _ScreeningEntry(
                  onTap: () =>
                      context.push(Routes.employerJobScreening(widget.jobId)),
                ),
              ),
            Expanded(
              child: async.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () =>
                      ref.invalidate(jobApplicantsProvider(widget.jobId)),
                ),
                data: (applicants) {
                  if (applicants.isEmpty) {
                    return JzEmptyState(
                      icon: Icons.people_outline_rounded,
                      title: l.noApplicantsTitle,
                      message: l.noApplicantsBody,
                    );
                  }

                  final counts = <ApplicationStatus, int>{};
                  for (final a in applicants) {
                    counts[a.status] = (counts[a.status] ?? 0) + 1;
                  }

                  final sorted = applyApplicantFilters(
                    sortApplicants(applicants, _sort),
                    facets,
                    filters: _filters,
                    screeningSort: _screeningSort,
                  );
                  final filtered = _statusFilter == null
                      ? sorted
                      : sorted.where((a) => a.status == _statusFilter).toList();
                  final hasQuestions = applicants.any(
                    (a) => a.screeningQA.isNotEmpty,
                  );
                  final sortAvailable =
                      facets != null &&
                      facets.values.any((f) => f.screeningScore != null);

                  return Column(
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(
                          AppSpacing.lg,
                          0,
                          AppSpacing.lg,
                          AppSpacing.md,
                        ),
                        child: ApplicantSortBar(
                          sort: _sort,
                          onSort: (s) => setState(() => _sort = s),
                          onMap: () => context.push(
                            Routes.employerJobApplicantsMap(widget.jobId),
                          ),
                          statusCounts: counts,
                          statusFilter: _statusFilter,
                          onStatusFilter: (s) =>
                              setState(() => _statusFilter = s),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(
                          AppSpacing.lg,
                          0,
                          AppSpacing.lg,
                          AppSpacing.md,
                        ),
                        child: ApplicantPlanFilters(
                          filters: _filters,
                          onFilters: (f) => setState(() => _filters = f),
                          screeningSort: _screeningSort,
                          onScreeningSort: (v) =>
                              setState(() => _screeningSort = v),
                          filtersAvailable: facets != null,
                          sortAvailable: sortAvailable,
                          hasQuestions: hasQuestions,
                          onLocked: () => context.push(Routes.employerPlans),
                        ),
                      ),
                      Expanded(
                        child: filtered.isEmpty
                            ? JzEmptyState(
                                icon: Icons.filter_list_rounded,
                                title: _filters.isNotEmpty
                                    ? l.applicantFiltersNone
                                    : l.noApplicantsForStatus,
                                message: '',
                              )
                            : ListView.separated(
                                padding: const EdgeInsets.fromLTRB(
                                  AppSpacing.lg,
                                  0,
                                  AppSpacing.lg,
                                  AppSpacing.lg,
                                ),
                                itemCount: filtered.length,
                                separatorBuilder: (_, _) =>
                                    const SizedBox(height: AppSpacing.md),
                                itemBuilder: (context, i) => ApplicantCard(
                                  applicant: filtered[i],
                                  onTap: () => context.push(
                                    Routes.employerApplicant(filtered[i].id),
                                    extra: filtered[i],
                                  ),
                                ),
                              ),
                      ),
                    ],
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

/// The way into the vacancy's AI screening: the switch, the ranking.
class _ScreeningEntry extends StatelessWidget {
  const _ScreeningEntry({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Material(
      color: colors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: BorderSide(color: colors.cardBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.md,
          ),
          child: Row(
            children: [
              Icon(Icons.auto_awesome_outlined, color: colors.textPrimary),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l.employerAiScreeningLink,
                      style: context.text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      l.employerAiScreeningLinkHint,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Icon(Icons.chevron_right_rounded, color: colors.textSecondary),
            ],
          ),
        ),
      ),
    );
  }
}

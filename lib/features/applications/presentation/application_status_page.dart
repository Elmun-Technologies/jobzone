import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/enums/enums.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../jobs/presentation/util/job_labels.dart';
import '../application/applications_controller.dart';
import '../data/application_operation_error.dart';
import '../data/applications_repository.dart';
import '../domain/application.dart';
import 'util/status_label.dart';
import 'widgets/status_timeline.dart';

class ApplicationStatusPage extends ConsumerStatefulWidget {
  const ApplicationStatusPage({
    super.key,
    this.application,
    this.applicationId,
  });

  /// The application when we already have it (tapped from the list).
  final Application? application;

  /// Its id when we don't — a deep-link from an "application update"
  /// notification carries only the id, so the page loads it then instead of
  /// showing the empty state.
  final String? applicationId;

  @override
  ConsumerState<ApplicationStatusPage> createState() =>
      _ApplicationStatusPageState();
}

class _ApplicationStatusPageState extends ConsumerState<ApplicationStatusPage> {
  bool _confirmingWithdraw = false;
  bool _withdrawing = false;
  String? _withdrawnId;
  Application? _withdrawnSnapshot;

  Widget _topBar(BuildContext context) => JzTopBar(
    title: context.l10n.applicationStatusTitle,
    backFallback: () => context.go(Routes.accountApplications),
  );

  @override
  Widget build(BuildContext context) {
    final direct = widget.application;
    if (direct != null) {
      // Prefer a refreshed list entry to the snapshot passed by the previous
      // screen, but keep the snapshot if the list is currently unavailable.
      final current = ref.watch(applicationsControllerProvider).value;
      final latest = current?.where((a) => a.id == direct.id).firstOrNull;
      return _view(context, ref, latest ?? direct);
    }
    final id = widget.applicationId;
    if (id == null) return _view(context, ref, null);
    return ref
        .watch(applicationByIdProvider(id))
        .when(
          data: (loaded) => _view(
            context,
            ref,
            loaded ?? (_withdrawnId == id ? _withdrawnSnapshot : null),
          ),
          loading: () => Scaffold(
            body: SafeArea(
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: _topBar(context),
                  ),
                  const Expanded(
                    child: Center(child: CircularProgressIndicator()),
                  ),
                ],
              ),
            ),
          ),
          error: (_, _) => _errorOrWithdrawn(context, id),
        );
  }

  Widget _errorOrWithdrawn(BuildContext context, String id) {
    if (_withdrawnId == id && _withdrawnSnapshot != null) {
      return _view(context, ref, _withdrawnSnapshot);
    }
    final l = context.l10n;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: _topBar(context),
            ),
            Expanded(
              child: JzErrorState(
                title: l.errorTitle,
                message: l.errUnknown,
                retryLabel: l.retry,
                onRetry: () => ref.invalidate(applicationByIdProvider(id)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _view(BuildContext context, WidgetRef ref, Application? application) {
    final l = context.l10n;
    final colors = context.colors;
    final app = application;

    if (app == null) {
      return Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: _topBar(context),
              ),
              Expanded(
                child: JzEmptyState(
                  icon: Icons.description_outlined,
                  title: l.noApplicationsTitle,
                ),
              ),
            ],
          ),
        ),
      );
    }

    final job = app.job;
    final status = _withdrawnId == app.id
        ? ApplicationStatus.withdrawn
        : app.status;
    final statusColor = applicationStatusColor(context, status);
    final letter = job.companyName.isEmpty
        ? '?'
        : job.companyName.substring(0, 1).toUpperCase();
    final salary = job.salaryText == null
        ? '—'
        : '${job.salaryText}${salaryPeriodLabel(context, job.salaryPeriod) != null ? ' ${salaryPeriodLabel(context, job.salaryPeriod)}' : ''}';

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: _topBar(context),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(AppSpacing.lg),
                children: [
                  Center(
                    child: Column(
                      children: [
                        Container(
                          width: 72,
                          height: 72,
                          decoration: BoxDecoration(
                            color: colors.primary,
                            shape: BoxShape.circle,
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            letter,
                            style: context.text.headlineMedium?.copyWith(
                              color: context.colors.onPrimary,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        Text(
                          job.title,
                          style: context.text.titleLarge?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          [
                            job.companyName,
                            job.locationText,
                          ].where((s) => s.isNotEmpty).join(' - '),
                          style: context.text.bodyMedium?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.lg,
                            vertical: AppSpacing.sm,
                          ),
                          decoration: BoxDecoration(
                            color: statusColor.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(AppRadius.pill),
                          ),
                          child: Text(
                            applicationStatusLabel(context, status),
                            style: context.text.labelLarge?.copyWith(
                              color: statusColor,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  Row(
                    children: [
                      Expanded(
                        child: _InfoCard(
                          icon: Icons.payments_outlined,
                          label: l.salaryLabel,
                          value: salary,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: _InfoCard(
                          icon: Icons.work_outline_rounded,
                          label: l.fieldJobType,
                          value: jobTypeLabel(context, job.jobType) ?? '—',
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Row(
                    children: [
                      Expanded(
                        child: _InfoCard(
                          icon: Icons.laptop_mac_rounded,
                          label: l.fieldWorkingModel,
                          value:
                              workingModelLabel(context, job.workingModel) ??
                              '—',
                        ),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: _InfoCard(
                          icon: Icons.bar_chart_rounded,
                          label: l.fieldLevel,
                          value:
                              experienceLabel(context, job.experienceLevel) ??
                              '—',
                        ),
                      ),
                    ],
                  ),
                  // Where it stands over time — the employer side has always
                  // shown this; the seeker, whose application it is, did not.
                  ...switch (ref.watch(statusHistoryProvider(app.id))) {
                    AsyncData(:final value) when value.isNotEmpty => [
                      const SizedBox(height: AppSpacing.xl),
                      Text(
                        l.statusTimelineTitle,
                        style: context.text.titleSmall,
                      ),
                      const SizedBox(height: AppSpacing.md),
                      StatusTimeline(events: value),
                    ],
                    _ => const <Widget>[],
                  },
                ],
              ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  AppSpacing.sm,
                  AppSpacing.lg,
                  AppSpacing.lg,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (status != ApplicationStatus.withdrawn &&
                        status != ApplicationStatus.hired &&
                        status != ApplicationStatus.rejected)
                      JzPrimaryButton(
                        label: l.withdrawApplication,
                        loading: _withdrawing,
                        onPressed: () => _confirmWithdraw(app),
                      ),
                    const SizedBox(height: AppSpacing.xs),
                    // Only while the vacancy is still live. A closed one is not
                    // in `job_feed` for anyone but its owner, so this button
                    // used to land the applicant on "no jobs found" — the
                    // empty-search screen, as if the app had mislaid the job
                    // rather than the employer having closed it.
                    if (job.status == 'open')
                      TextButton(
                        onPressed: () =>
                            context.push(Routes.jobDetails(job.id)),
                        child: Text(
                          l.viewJobDetails,
                          style: context.text.titleMedium?.copyWith(
                            color: colors.primary,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      )
                    else
                      Text(
                        l.applicationVacancyUnavailable,
                        style: context.text.bodyMedium?.copyWith(
                          color: colors.textSecondary,
                        ),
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

  Future<void> _confirmWithdraw(Application app) async {
    if (_confirmingWithdraw || _withdrawing) return;
    _confirmingWithdraw = true;
    final l = context.l10n;
    final bool? confirmed;
    try {
      confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(l.withdrawApplicationConfirmTitle),
          content: Text(l.withdrawApplicationConfirmBody),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: Text(l.cancel),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text(l.withdrawApplication),
            ),
          ],
        ),
      );
    } finally {
      _confirmingWithdraw = false;
    }
    if (confirmed != true || !mounted) return;
    setState(() => _withdrawing = true);
    try {
      await ref.read(applicationsControllerProvider.notifier).withdraw(app.id);
      if (!mounted) return;
      setState(() {
        _withdrawnId = app.id;
        _withdrawnSnapshot = app;
      });
      ref.invalidate(applicationByIdProvider(app.id));
      ref.invalidate(statusHistoryProvider(app.id));
      showInfoSnack(context, l.applicationWithdrawn);
    } on PostgrestException catch (e) {
      if (!mounted) return;
      final err = classifyApplicationOperationError(e);
      if (err == ApplicationOperationError.withdrawalFinalStatus) {
        ref.invalidate(applicationsControllerProvider);
        ref.invalidate(applicationByIdProvider(app.id));
        ref.invalidate(statusHistoryProvider(app.id));
        ref.invalidate(statusHistoryProvider(app.id));
        showErrorSnack(context, l.applicationWithdrawalFinalStatus);
      } else {
        showErrorSnack(context, l.errUnknown);
      }
    } catch (_) {
      if (mounted) showErrorSnack(context, l.errUnknown);
    } finally {
      if (mounted) setState(() => _withdrawing = false);
    }
  }
}

class _InfoCard extends StatelessWidget {
  const _InfoCard({
    required this.icon,
    required this.label,
    required this.value,
  });
  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: colors.cardBorder),
      ),
      child: Row(
        children: [
          Icon(icon, color: colors.primary, size: 22),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: context.text.labelSmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  value,
                  style: context.text.titleSmall?.copyWith(
                    color: colors.primary,
                    fontWeight: FontWeight.w700,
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

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../applications/application/applications_controller.dart';
import '../../../applications/data/application_operation_error.dart';
import '../../../profile/application/cv_providers.dart';
import '../../../profile/data/profile_repository.dart';
import '../../application/jobs_providers.dart';
import '../../domain/job.dart';
import '../../../subscriptions/presentation/early_access_notice.dart';
import 'resume_pick_sheet.dart';

/// One-tap "apply with my profile" action for a job card — no cover letter, no
/// screening form. Mirrors the web QuickApplyButton's gating exactly, so both
/// clients behave the same:
///  - a job with a REQUIRED screening question or that wants a cover letter
///    can't skip the form — routes to the full apply page instead;
///  - an incomplete profile is useless to an employer — routes to Profile;
///  - otherwise applies immediately; a duplicate is reported separately and
///    the application list is refreshed.
class QuickApplyButton extends ConsumerStatefulWidget {
  const QuickApplyButton({super.key, required this.job, this.pill = false});

  final Job job;

  /// When true, renders as a labelled ink "⚡ Apply" pill (used in the job
  /// card footer) instead of the bare bolt icon.
  final bool pill;

  @override
  ConsumerState<QuickApplyButton> createState() => _QuickApplyButtonState();
}

class _QuickApplyButtonState extends ConsumerState<QuickApplyButton> {
  bool _pending = false;

  bool get _needsForm =>
      widget.job.requireCoverLetter ||
      widget.job.screeningQuestions.any((q) => q.required);

  Future<void> _onTap() async {
    final l = context.l10n;
    if (_pending) return;
    if (_needsForm) {
      ref.invalidate(jobByIdProvider(widget.job.id));
      context.push(Routes.applyJob(widget.job.id));
      return;
    }
    setState(() => _pending = true);
    try {
      final profile = await ref.read(currentProfileProvider.future);
      final hasProfile = (profile?.fullName ?? '').trim().isNotEmpty;
      if (!mounted) return;
      if (!hasProfile) {
        setState(() => _pending = false);
        context.push(Routes.profile);
        return;
      }

      // Which CV goes with this application. One tap used to send *none*:
      // `resume_id` stayed null even for a seeker with CVs on file, so the
      // employer got an application with nothing attached. Now: exactly one
      // saved CV attaches itself; several ask first, because a seeker keeps
      // separate CVs deliberately and guessing sends the wrong one to a real
      // employer. If a CV is required, give them the uploader first.
      final resumes = await ref.read(resumesControllerProvider.future);
      if (!mounted) return;
      final usable = resumes.where((r) => r.id != null).toList();
      if (usable.isEmpty && !widget.job.allowIncompleteResume) {
        ref.invalidate(jobByIdProvider(widget.job.id));
        context.push(Routes.applyJob(widget.job.id));
        return;
      }
      String? resumeId;
      if (usable.length == 1) {
        resumeId = usable.single.id;
      } else if (usable.length > 1) {
        if (!mounted) return;
        // Keep pending while the sheet is open to prevent duplicate taps.
        final picked = await showResumePickSheet(context, usable);
        if (picked == null) return; // dismissed — nothing sent
        if (!mounted) return;
        resumeId = picked.id;
      }

      await ref
          .read(applicationsControllerProvider.notifier)
          .apply(job: widget.job, resumeId: resumeId);
      if (mounted) {
        showSuccessSnack(context, l.applicationSubmittedShort);
      }
    } on PostgrestException catch (e) {
      if (!mounted) return;
      switch (classifyApplicationOperationError(e)) {
        case ApplicationOperationError.duplicate:
          ref.invalidate(applicationsControllerProvider);
          showInfoSnack(context, l.alreadyApplied);
        case ApplicationOperationError.requirementsChanged:
          // The job card may be stale; force a fresh job before opening the
          // full form rather than sending the same incomplete request again.
          ref.invalidate(jobByIdProvider(widget.job.id));
          showInfoSnack(context, l.applicationRequirementsChanged);
          context.push(Routes.applyJob(widget.job.id));
        case ApplicationOperationError.jobUnavailable:
          showErrorSnack(context, l.applicationJobUnavailable);
        case ApplicationOperationError.invalidResume:
          ref.invalidate(resumesControllerProvider);
          showErrorSnack(context, l.applicationResumeUnavailable);
        case ApplicationOperationError.earlyAccess:
          showEarlyAccessSnack(context);
        case ApplicationOperationError.withdrawalFinalStatus:
        case ApplicationOperationError.alreadyWithdrawn:
        case ApplicationOperationError.unknown:
          showErrorSnack(context, l.errUnknown);
      }
    } catch (_) {
      if (mounted) showErrorSnack(context, l.errUnknown);
    } finally {
      if (mounted) setState(() => _pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final applied = ref.watch(hasAppliedProvider(widget.job.id));

    final state = applied
        ? _ApplyState.applied
        : (_pending ? _ApplyState.pending : _ApplyState.idle);

    // A single AnimatedSwitcher so every state change (idle → pending →
    // applied) pops in with a scale + fade rather than snapping.
    final child = widget.pill
        ? _buildPill(context, state)
        : _buildIcon(context, state);

    if (MediaQuery.disableAnimationsOf(context)) return child;
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 220),
      switchInCurve: Curves.easeOutBack,
      switchOutCurve: Curves.easeIn,
      transitionBuilder: (c, a) => ScaleTransition(
        scale: a,
        child: FadeTransition(opacity: a, child: c),
      ),
      child: KeyedSubtree(key: ValueKey(state), child: child),
    );
  }

  Widget _buildIcon(BuildContext context, _ApplyState state) {
    final l = context.l10n;
    final colors = context.colors;
    switch (state) {
      case _ApplyState.applied:
        return Semantics(
          label: l.quickApplied,
          child: Icon(Icons.check_circle_rounded, color: colors.primary),
        );
      case _ApplyState.pending:
        if (MediaQuery.disableAnimationsOf(context)) {
          return Icon(
            Icons.hourglass_top_rounded,
            size: 20,
            semanticLabel: l.quickApply,
          );
        }
        return SizedBox(
          width: 20,
          height: 20,
          child: CircularProgressIndicator(
            strokeWidth: 2,
            color: colors.primary,
          ),
        );
      case _ApplyState.idle:
        return Semantics(
          button: true,
          label: l.quickApply,
          child: InkResponse(
            enableFeedback: false,
            onTap: _onTap,
            child: Icon(Icons.bolt_rounded, color: colors.primary),
          ),
        );
    }
  }

  Widget _buildPill(BuildContext context, _ApplyState state) {
    final l = context.l10n;
    final colors = context.colors;
    const shape = StadiumBorder();

    if (state == _ApplyState.applied) {
      return Semantics(
        label: l.quickApplied,
        child: Container(
          height: 40,
          // Same outer height as the tappable pill it replaces, so the card
          // does not shift when the state flips.
          margin: const EdgeInsets.symmetric(vertical: 4),
          padding: const EdgeInsets.symmetric(horizontal: 14),
          decoration: ShapeDecoration(
            color: colors.surfaceVariant,
            shape: shape,
          ),
          alignment: Alignment.center,
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.check_rounded, size: 17, color: colors.success),
              const SizedBox(width: 6),
              Text(
                l.quickApplied,
                style: context.text.labelLarge?.copyWith(
                  color: colors.textSecondary,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      );
    }

    final pending = state == _ApplyState.pending;
    // The pill is drawn 40 high; the transparent band above and below it
    // takes the tap too, so the target is the platforms' 48dp minimum.
    return Semantics(
      button: true,
      label: l.quickApply,
      onTap: pending ? null : _onTap,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: pending ? null : _onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Material(
            color: colors.textPrimary,
            shape: shape,
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              enableFeedback: false,
              onTap: pending ? null : _onTap,
              child: SizedBox(
                height: 40,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: pending
                        ? [
                            if (MediaQuery.disableAnimationsOf(context))
                              Icon(
                                Icons.hourglass_top_rounded,
                                size: 18,
                                color: colors.surface,
                              )
                            else
                              SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: colors.surface,
                                ),
                              ),
                          ]
                        : [
                            Icon(
                              Icons.bolt_rounded,
                              size: 18,
                              color: colors.surface,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              l.applyShort,
                              style: context.text.labelLarge?.copyWith(
                                color: colors.surface,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

enum _ApplyState { idle, pending, applied }

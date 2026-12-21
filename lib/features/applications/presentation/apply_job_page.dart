import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:iconsax_plus/iconsax_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../jobs/application/jobs_providers.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/domain/screening_question.dart';
import '../../jobs/presentation/widgets/job_route_state.dart';
import '../../jobs/presentation/widgets/job_source_actions.dart';
import '../../profile/application/cv_providers.dart';
import '../../profile/data/cv_repository.dart';
import '../../profile/domain/cv_models.dart';
import '../application/applications_controller.dart';
import '../data/application_operation_error.dart';
import '../data/applications_repository.dart' show NotSignedIn;
import '../../subscriptions/presentation/early_access_notice.dart';

class ApplyJobPage extends ConsumerStatefulWidget {
  const ApplyJobPage({super.key, required this.jobId});
  final String jobId;

  @override
  ConsumerState<ApplyJobPage> createState() => _ApplyJobPageState();
}

class _ApplyJobPageState extends ConsumerState<ApplyJobPage> {
  final _text = TextEditingController();
  final Map<String, dynamic> _answers = {};
  PlatformFile? _cvFile;
  bool _submitting = false;

  /// Id of an already-uploaded résumé to attach, when the seeker picked one
  /// instead of uploading a new file. Null once [_cvFile] is set.
  String? _savedResumeId;

  /// Whether [_savedResumeId] has been seeded from the seeker's résumé list.
  bool _resumeSeeded = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  /// Preselect the seeker's default résumé (or the newest, since the list is
  /// ordered newest-first) the first time it loads, so an applicant who
  /// already uploaded a CV doesn't have to find the file again.
  void _seedResume(List<Resume> resumes) {
    if (_resumeSeeded || _cvFile != null || resumes.isEmpty) return;
    _resumeSeeded = true;
    final preferred = resumes.firstWhere(
      (r) => r.isDefault,
      orElse: () => resumes.first,
    );
    _savedResumeId = preferred.id;
  }

  Future<void> _pickCv() async {
    if (_submitting) return;
    final res = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['pdf', 'doc', 'docx'],
    );
    if (mounted && !_submitting && res != null && res.files.isNotEmpty) {
      // A freshly picked file wins over whatever was selected from the list.
      setState(() {
        _cvFile = res.files.first;
        _savedResumeId = null;
      });
    }
  }

  Future<void> _submit(Job job) async {
    if (_submitting) return;
    for (final q in job.screeningQuestions) {
      if (q.required) {
        final a = _answers[q.id];
        final missing = a == null || (a is String && a.trim().isEmpty);
        final invalidYesNo = q.type == 'yesno' && a is! bool;
        final invalidText = q.type != 'yesno' && a is! String;
        final invalidChoice =
            (q.type == 'choice' || q.type == 'multiple_choice') &&
            q.options.isNotEmpty &&
            (a is! String || !q.options.contains(a.trim()));
        if (missing || invalidYesNo || invalidText || invalidChoice) {
          showErrorSnack(context, context.l10n.answerAllRequired);
          return;
        }
      }
    }
    if (job.requireCoverLetter && _text.text.trim().isEmpty) {
      showErrorSnack(context, context.l10n.valCoverLetterRequired);
      return;
    }
    // When the employer won't accept an incomplete resume, a CV is mandatory —
    // but an already-uploaded one counts. This used to demand a freshly picked
    // file on every application, and since `allow_incomplete_resume` defaults
    // to false that blocked most applications for anyone whose CV was already
    // in Yolla.
    if (!job.allowIncompleteResume &&
        _cvFile == null &&
        _savedResumeId == null) {
      showErrorSnack(context, context.l10n.resumeRequired);
      return;
    }
    setState(() => _submitting = true);
    try {
      // Actually upload the picked CV and attach it to the application — the
      // earlier version captured only the file name and dropped the file.
      String? resumeId = _savedResumeId;
      final cv = _cvFile;
      if (cv != null) {
        // file_picker 12: read bytes on demand instead of the deprecated
        // withData/bytes (reads from the path on mobile, the blob on web).
        resumeId = await ref
            .read(cvRepositoryProvider)
            .addResume(
              title: cv.name,
              fileName: cv.name,
              bytes: await cv.readAsBytes(),
              mimeType: _mimeFor(cv.extension),
            );
        if (!mounted) return;
        if (resumeId == null) throw const NotSignedIn();
        // Reuse the uploaded file if the insert fails or requirements change;
        // retrying must not create another résumé on every attempt.
        setState(() {
          _savedResumeId = resumeId;
          _cvFile = null;
          _resumeSeeded = true;
        });
        ref.invalidate(resumesControllerProvider);
      }
      // Do not submit answers to questions removed after a refresh.
      final currentAnswers = <String, dynamic>{
        for (final q in job.screeningQuestions)
          if (_answers.containsKey(q.id)) q.id: _answers[q.id],
      };
      await ref
          .read(applicationsControllerProvider.notifier)
          .apply(
            job: job,
            coverLetter: _text.text.trim().isEmpty ? null : _text.text.trim(),
            answers: currentAnswers.isEmpty ? null : currentAnswers,
            resumeId: resumeId,
          );
      // pushReplacement (not go) so the stack behind this page (home ->
      // jobDetails -> apply) survives — otherwise the success screen's back
      // button has nothing to pop.
      if (mounted) {
        context.pushReplacement(Routes.applySuccess(widget.jobId));
      }
    } on NotSignedIn {
      if (mounted) {
        showErrorSnack(context, context.l10n.errUnknown);
        context.go(Routes.signIn);
      }
    } on PostgrestException catch (e) {
      if (!mounted) return;
      final l = context.l10n;
      switch (classifyApplicationOperationError(e)) {
        case ApplicationOperationError.duplicate:
          ref.invalidate(applicationsControllerProvider);
          showErrorSnack(context, l.alreadyApplied);
        case ApplicationOperationError.requirementsChanged:
          // State (letter, answers, selected CV) remains on this page while
          // the current vacancy is fetched again.
          showErrorSnack(context, l.applicationRequirementsChanged);
          try {
            ref.invalidate(jobByIdProvider(widget.jobId));
            await ref.read(jobByIdProvider(widget.jobId).future);
          } catch (_) {
            // The page's retry state handles a failed reload; keep the draft.
          }
        case ApplicationOperationError.jobUnavailable:
          ref.invalidate(jobByIdProvider(widget.jobId));
          showErrorSnack(context, l.applicationJobUnavailable);
        case ApplicationOperationError.invalidResume:
          setState(() {
            _savedResumeId = null;
            _resumeSeeded = true;
          });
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
      if (mounted) showErrorSnack(context, context.l10n.errUnknown);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  String _mimeFor(String? ext) => switch (ext?.toLowerCase()) {
    'pdf' => 'application/pdf',
    'doc' => 'application/msword',
    'docx' =>
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    _ => 'application/octet-stream',
  };

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final jobAsync = ref.watch(jobByIdProvider(widget.jobId));

    return Scaffold(
      body: jobAsync.when(
        loading: () => const JobRouteState(child: JzLoader()),
        error: (_, _) => JobRouteState(
          onRetry: () => ref.invalidate(jobByIdProvider(widget.jobId)),
        ),
        data: (job) {
          if (job == null || job.isClosed) return const JobRouteState();
          if (job.isImported) {
            return JobRouteState(
              child: JzEmptyState(
                icon: Icons.info_outline_rounded,
                title: importedJobNotice(context, job),
                action: OutlinedButton(
                  onPressed: () =>
                      context.pushReplacement(Routes.jobDetails(job.id)),
                  child: Text(l.viewJobDetails),
                ),
              ),
            );
          }
          final application = ref.watch(applicationForJobProvider(job.id));
          if (application != null && !_submitting) {
            return JobRouteState(
              child: JzEmptyState(
                icon: Icons.check_circle_outline_rounded,
                title: l.alreadyApplied,
                message: job.title,
                action: OutlinedButton(
                  onPressed: () => context.pushReplacement(
                    Routes.applicationStatus(application.id),
                    extra: application,
                  ),
                  child: Text(l.applicationStatusTitle),
                ),
              ),
            );
          }
          return _form(job);
        },
      ),
    );
  }

  Widget _form(Job job) {
    final l = context.l10n;
    final resumes = ref.watch(resumesControllerProvider);
    final savedResumes = resumes.value ?? const <Resume>[];
    _seedResume(savedResumes);
    return SafeArea(
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: JzTopBar(
              title: l.applyTitle,
              backFallback: () => context.go(Routes.jobDetails(job.id)),
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                0,
                AppSpacing.lg,
                AppSpacing.lg,
              ),
              children: [
                Text(
                  job.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.text.titleLarge?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  [
                    job.companyName,
                    job.locationText,
                  ].where((s) => s.trim().isNotEmpty).join(' · '),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.text.bodyMedium?.copyWith(
                    color: context.colors.textSecondary,
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                Text(
                  job.allowIncompleteResume
                      ? l.uploadCvResume
                      : '${l.uploadCvResume} *',
                  style: context.text.labelLarge,
                ),
                const SizedBox(height: AppSpacing.sm),
                if (resumes.isLoading && _cvFile == null)
                  const Padding(
                    padding: EdgeInsets.only(bottom: AppSpacing.md),
                    child: LinearProgressIndicator(),
                  ),
                if (resumes.hasError && _cvFile == null)
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          l.savedResumesLoadError,
                          style: context.text.bodyMedium,
                        ),
                      ),
                      TextButton(
                        onPressed: () =>
                            ref.invalidate(resumesControllerProvider),
                        child: Text(l.retry),
                      ),
                    ],
                  ),
                _SavedResumes(
                  resumes: savedResumes,
                  selectedId: _cvFile == null ? _savedResumeId : null,
                  onSelect: (id) {
                    if (_submitting) return;
                    setState(() {
                      _savedResumeId = id;
                      _cvFile = null;
                    });
                  },
                ),
                _UploadBox(fileName: _cvFile?.name, onTap: _pickCv),
                const SizedBox(height: AppSpacing.lg),
                if (job.screeningQuestions.isNotEmpty) ...[
                  Text(l.screeningSection, style: context.text.labelLarge),
                  const SizedBox(height: AppSpacing.sm),
                  for (final q in job.screeningQuestions)
                    Padding(
                      key: ValueKey(q.id),
                      padding: const EdgeInsets.only(bottom: AppSpacing.lg),
                      child: _ScreeningAnswerField(
                        question: q,
                        value: _answers[q.id],
                        onChanged: (v) {
                          // The text field already paints its edits.
                          // Only choice chips need a selection repaint.
                          if (q.type == 'yesno' || q.options.isNotEmpty) {
                            setState(() => _answers[q.id] = v);
                          } else {
                            _answers[q.id] = v;
                          }
                        },
                      ),
                    ),
                ],
                Text(
                  job.requireCoverLetter ? '${l.addText} *' : l.addText,
                  style: context.text.labelLarge,
                ),
                const SizedBox(height: AppSpacing.sm),
                JzTextField(
                  controller: _text,
                  hint: l.coverLetterHint,
                  maxLines: 6,
                  minLines: 5,
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: JzPrimaryButton(
              label: l.submit,
              loading: _submitting,
              hapticOnPress: false,
              onPressed:
                  resumes.isLoading &&
                      !job.allowIncompleteResume &&
                      _cvFile == null &&
                      _savedResumeId == null
                  ? null
                  : () => _submit(job),
            ),
          ),
        ],
      ),
    );
  }
}

/// The seeker's already-uploaded résumés, as selectable rows. Renders nothing
/// when there are none, so a first-time applicant still just sees the upload
/// box.
class _SavedResumes extends StatelessWidget {
  const _SavedResumes({
    required this.resumes,
    required this.selectedId,
    required this.onSelect,
  });

  final List<Resume> resumes;
  final String? selectedId;
  final ValueChanged<String?> onSelect;

  @override
  Widget build(BuildContext context) {
    if (resumes.isEmpty) return const SizedBox.shrink();
    final colors = context.colors;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final r in resumes)
          if (r.id != null)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: InkWell(
                onTap: () => onSelect(r.id),
                borderRadius: BorderRadius.circular(AppRadius.md),
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  decoration: BoxDecoration(
                    color: colors.surfaceVariant,
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    border: Border.all(
                      color: r.id == selectedId
                          ? colors.primary
                          : Colors.transparent,
                      width: 1.5,
                    ),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        r.id == selectedId
                            ? Icons.radio_button_checked_rounded
                            : Icons.radio_button_unchecked_rounded,
                        color: r.id == selectedId
                            ? colors.primary
                            : colors.textSecondary,
                        size: 20,
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              r.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: context.text.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            if (r.sizeText != null)
                              Text(
                                r.sizeText!,
                                style: context.text.bodySmall?.copyWith(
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
            ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          context.l10n.orUploadNewCv,
          style: context.text.bodySmall?.copyWith(color: colors.textSecondary),
        ),
        const SizedBox(height: AppSpacing.sm),
      ],
    );
  }
}

class _UploadBox extends StatelessWidget {
  const _UploadBox({required this.fileName, required this.onTap});
  final String? fileName;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Material(
      color: colors.surfaceVariant,
      borderRadius: BorderRadius.circular(AppRadius.md),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(
            vertical: AppSpacing.lg,
            horizontal: AppSpacing.md,
          ),
          child: Column(
            children: [
              Icon(
                IconsaxPlusBold.document_upload,
                color: colors.primary,
                size: 40,
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(
                fileName ?? context.l10n.browseFile,
                style: context.text.bodyMedium?.copyWith(
                  color: fileName == null
                      ? colors.textSecondary
                      : colors.primary,
                  fontWeight: fileName == null ? null : FontWeight.w600,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Renders the input for one screening question by type: yes/no chips for
/// `yesno`, a numeric/text field otherwise. Answers are reported via [onChanged].
class _ScreeningAnswerField extends StatelessWidget {
  const _ScreeningAnswerField({
    required this.question,
    required this.value,
    required this.onChanged,
  });

  final ScreeningQuestion question;
  final Object? value;
  final ValueChanged<Object?> onChanged;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final label = question.required ? '${question.label} *' : question.label;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        if (question.type == 'yesno')
          Row(
            children: [
              ChoiceChip(
                label: Text(l.yes),
                selected: value == true,
                onSelected: (_) => onChanged(true),
              ),
              const SizedBox(width: AppSpacing.sm),
              ChoiceChip(
                label: Text(l.no),
                selected: value == false,
                onSelected: (_) => onChanged(false),
              ),
            ],
          )
        // A single-choice question — render the employer's options as chips.
        // Accept both type strings: mobile posts 'multiple_choice', web 'choice'.
        else if ((question.type == 'multiple_choice' ||
                question.type == 'choice') &&
            question.options.isNotEmpty)
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final opt in question.options)
                ChoiceChip(
                  label: Text(opt),
                  selected: value == opt,
                  onSelected: (_) => onChanged(opt),
                ),
            ],
          )
        else
          TextFormField(
            initialValue: value is String ? value as String : null,
            keyboardType: question.type == 'number'
                ? TextInputType.number
                : TextInputType.text,
            onChanged: onChanged,
          ),
      ],
    );
  }
}

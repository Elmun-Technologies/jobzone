import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';

import '../../../../app/router/routes.dart';
import '../../../../core/config/env.dart';
import '../../../../core/feedback/app_feedback.dart';
import '../../../../core/utils/validators.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/jz_map/jz_location_picker.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../jobs/data/categories_repository.dart';
import '../../../jobs/domain/job.dart';
import '../../../jobs/presentation/category_label.dart';
import '../../../jobs/presentation/job_details_page.dart';
import '../../data/ai_content_repository.dart';
import '../../data/employer_jobs_repository.dart';
import '../../domain/publish_gate.dart';
import 'job_description_section.dart';
import 'job_employment_section.dart';
import 'job_form_widgets.dart';
import 'job_location_section.dart';
import 'job_post_fields.dart';
import 'job_requirements_section.dart';
import 'job_response_section.dart';
import 'job_salary_section.dart';
import 'listing_payment_page.dart';

/// Create or edit a job posting. Pass [job] (via the edit route's `extra`) to
/// prefill the form for editing; omit it to create a new posting.
class PostJobPage extends ConsumerStatefulWidget {
  const PostJobPage({super.key, this.job, this.duplicate = false});

  final Job? job;

  /// When true, [job] only prefills the form and a NEW posting is created
  /// (used by "duplicate / use as template").
  final bool duplicate;

  @override
  ConsumerState<PostJobPage> createState() => _PostJobPageState();
}

class _PostJobPageState extends ConsumerState<PostJobPage> {
  final _formKey = GlobalKey<FormState>();
  late final _fields = JobPostFields(widget.job);
  bool _saving = false;
  bool _generating = false;
  bool _dirty = false;

  bool get _isEdit => widget.job != null && !widget.duplicate;

  @override
  void initState() {
    super.initState();
    for (final controller in _fields.controllers) {
      controller.addListener(_markDirty);
    }
  }

  void _edit(VoidCallback edit) {
    setState(() {
      edit();
      _dirty = true;
    });
  }

  void _markDirty() {
    if (!_dirty) setState(() => _dirty = true);
  }

  @override
  void dispose() {
    _fields.dispose();
    super.dispose();
  }

  Future<void> _pickLocation() async {
    final picked = await Navigator.of(context).push<LatLng>(
      MaterialPageRoute(
        builder: (_) => JzLocationPicker(
          initial: _fields.lat != null && _fields.lng != null
              ? LatLng(_fields.lat!, _fields.lng!)
              : null,
        ),
      ),
    );
    if (mounted && picked != null) {
      setState(() {
        _fields.lat = picked.latitude;
        _fields.lng = picked.longitude;
        _dirty = true;
      });
    }
  }

  Future<void> _pickPublishAt() async {
    final now = DateTime.now();
    final lastDate = now.add(const Duration(days: 365));
    final selected = _fields.publishAt?.toLocal();
    final initial = selected == null || selected.isBefore(now)
        ? now
        : selected.isAfter(lastDate)
        ? lastDate
        : selected;
    final date = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: now,
      lastDate: lastDate,
      // Typing beats scrolling — same rationale as the profile DateField.
      initialEntryMode: DatePickerEntryMode.input,
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(initial),
    );
    if (time == null || !mounted) return;
    _edit(() {
      _fields.publishAt = DateTime(
        date.year,
        date.month,
        date.day,
        time.hour,
        time.minute,
      );
    });
  }

  String _fmtPublishAt(DateTime d) =>
      '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}'
      '.${d.year} ${d.hour.toString().padLeft(2, '0')}:'
      '${d.minute.toString().padLeft(2, '0')}';

  Future<void> _generate() async {
    if (_fields.title.text.trim().isEmpty) {
      showInfoSnack(context, context.l10n.aiNeedTitle);
      return;
    }
    final hasExisting =
        _fields.description.text.trim().isNotEmpty ||
        _fields.responsibilities.text.trim().isNotEmpty ||
        _fields.requirements.text.trim().isNotEmpty ||
        _fields.benefits.text.trim().isNotEmpty;
    if (hasExisting) {
      final l = context.l10n;
      final replace = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(l.aiOverwriteConfirmTitle),
          content: Text(l.aiOverwriteConfirmBody),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: Text(l.cancel),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text(l.aiGenerate),
            ),
          ],
        ),
      );
      if (replace != true || !mounted) return;
    }
    setState(() => _generating = true);
    try {
      // Resolve the category id to its human label so the prompt reads cleanly.
      final cats =
          ref.read(jobCategoriesProvider).value ?? const <JobCategory>[];
      final named = cats
          .where((c) => c.id == _fields.categoryId)
          .map((c) => c.name);
      final categoryName = named.isEmpty ? null : named.first;
      final locale = Localizations.localeOf(context).languageCode;
      final d = await ref
          .read(aiContentRepositoryProvider)
          .draftJob(
            title: _fields.title.text.trim(),
            category: categoryName,
            jobType: _fields.type,
            skills: _fields.skillList,
            locale: locale,
          );
      if (!mounted) return;
      setState(() {
        _fields.description.text = d.description;
        _fields.responsibilities.text = d.responsibilities;
        _fields.requirements.text = d.requirements;
        _fields.benefits.text = d.benefits;
      });
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  void _preview() {
    final job = _fields.snapshot(status: 'open');
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => JobPreviewPage(
          job: job.title.isEmpty ? job.copyWith(title: '—') : job,
        ),
      ),
    );
  }

  // A duplicate uses the original listing only as a template. Only the edit
  // path sends the existing id and publication history to the repository.
  Future<Job> _save(EmployerJobsRepository repo, Job job) => _isEdit
      ? repo.updateJob(job)
      : repo.createJob(
          title: job.title,
          jobType: job.jobType,
          experienceLevel: job.experienceLevel,
          workingModel: job.workingModel,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          salaryPeriod: job.salaryPeriod,
          payoutFrequency: job.payoutFrequency,
          salaryDisplay: job.salaryDisplay,
          startAvailability: job.startAvailability,
          schedulePattern: job.schedulePattern,
          hoursPerDay: job.hoursPerDay,
          nightShift: job.nightShift,
          formalization: job.formalization,
          womenFriendly: job.womenFriendly,
          driverLicenses: job.driverLicenses,
          languages: job.languages,
          terms: job.terms,
          salaryGross: job.salaryGross,
          requireCoverLetter: job.requireCoverLetter,
          disabilityFriendly: job.disabilityFriendly,
          allowIncompleteResume: job.allowIncompleteResume,
          showPhoneOnListing: job.showPhoneOnListing,
          contactPhone: job.contactPhone,
          currency: job.currency ?? 'UZS',
          categoryId: job.categoryId,
          lat: job.lat,
          lng: job.lng,
          addressText: job.addressText,
          city: job.city,
          region: job.region,
          district: job.district,
          skills: job.skills,
          description: job.description,
          responsibilities: job.responsibilities,
          requirements: job.requirements,
          benefits: job.benefits,
          screeningQuestions: job.screeningQuestions,
          status: job.status,
          publishAt: job.publishAt,
          educationRequired: job.educationRequired,
          workHours: job.workHours,
        );

  Future<void> _submit(String status) async {
    if (_saving) return;
    // The lazy list can unmount required fields when scrolled away. Validate
    // the snapshot as well as the currently visible form controls.
    final visibleFieldsValid = _formKey.currentState!.validate();
    if (_fields.title.text.trim().isEmpty) {
      showErrorSnack(
        context,
        '${context.l10n.fieldJobTitle} · ${context.l10n.valRequired}',
      );
      return;
    }
    if (!_fields.hasValidSalary) {
      showErrorSnack(context, context.l10n.valSalaryRequired);
      return;
    }
    if (!visibleFieldsValid) return;
    if (_fields.salaryDisplay == 'exact') {
      final min = JobPostFields.parseSalary(_fields.min.text);
      final max = JobPostFields.parseSalary(_fields.max.text);
      if (min != null && max != null && max < min) {
        showErrorSnack(context, context.l10n.valSalaryMaxLessMin);
        return;
      }
    }
    final publishAt = _fields.scheduleOn ? _fields.publishAt : null;
    if (_fields.scheduleOn &&
        (publishAt == null || !publishAt.isAfter(DateTime.now()))) {
      showErrorSnack(context, context.l10n.scheduleDateRequired);
      return;
    }
    if (!_fields.terms.valid(
      min: JobPostFields.parseSalary(_fields.min.text),
      max: JobPostFields.parseSalary(_fields.max.text),
      address: _fields.address.text,
      shift: _fields.timed,
      now: publishAt ?? DateTime.now(),
    )) {
      showErrorSnack(context, context.l10n.journeyCheck);
      return;
    }
    setState(() => _saving = true);
    final repo = ref.read(employerJobsRepositoryProvider);
    // Scheduled publish: a future publish_at keeps the job a draft until then.
    final scheduled = publishAt != null;
    final effectiveStatus = status == 'open' && scheduled ? 'draft' : status;
    final draft = _fields.snapshot(
      status: effectiveStatus,
      publishAt: publishAt?.toUtc(),
    );
    try {
      // Check the intent to publish before downgrading to draft. Scheduled
      // listings pay up front, including when an employer edits a draft.
      final charged =
          Env.hasSupabase &&
          isChargeableMarketEntry(
            wantsToGoLive: status == 'open',
            isEdit: _isEdit,
            firstPublishedAt: widget.job?.firstPublishedAt,
            currentStatus: widget.job?.status,
          ) &&
          await repo.listingPaymentDue();
      // While it is unpaid the row must stay a draft — including the edit
      // path, which would otherwise trip the guard.
      final job = charged ? draft.copyWith(status: 'draft') : draft;
      final saved = await _save(repo, job);
      if (!mounted) return;
      ref.invalidate(myJobsProvider);
      if (charged) {
        // 2nd+ vacancy: it's a draft awaiting payment → tier picker + gateway,
        // which publishes it. Leaving the page after either outcome is fine —
        // an unpaid draft simply waits in "My jobs" to be published later.
        // Editing lands here too (publishing a draft from this screen), in
        // which case the job already exists and keeps its id.
        await Navigator.of(context).push<bool>(
          MaterialPageRoute(
            builder: (_) => ListingPaymentPage(
              jobId: saved.id,
              jobTitle: saved.title,
              // A scheduled vacancy is paid for now but goes live at its own
              // time, so the checkout must not wait for `status = 'open'`.
              scheduledFor: publishAt,
            ),
          ),
        );
        if (mounted) context.pop();
      } else {
        final wentLive =
            saved.status == 'open' &&
            (!_isEdit || widget.job!.status != 'open');
        if (wentLive) {
          AppFeedback.confirmed();
        } else {
          AppFeedback.saved();
        }
        final l = context.l10n;
        showSuccessSnack(
          context,
          saved.reviewDeclined
              ? l.journeyChanges
              : saved.reviewPending
              ? l.journeyReview
              : wentLive
              ? l.payPublishedTitle
              : scheduled && saved.publishAt != null
              ? l.jobScheduledToast
              : l.jobSavedToast,
        );
        if (mounted) context.pop();
      }
    } catch (e) {
      if (!mounted) return;
      showErrorSnack(context, localizedError(context, e));
      // No company yet → send them straight to create one so they can
      // publish next; without this the user hits the same wall on retry.
      if (e is NoCompanyError) context.push(Routes.employerOnboard);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return PopScope(
      canPop: !_dirty || _saving,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop || !_dirty) return;
        final leave = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text(l.discardChangesTitle),
            content: Text(l.discardChangesBody),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: Text(l.cancel),
              ),
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: Text(l.yesRemove),
              ),
            ],
          ),
        );
        if (leave == true && context.mounted) {
          setState(() => _dirty = false);
          Navigator.of(context).pop();
        }
      },
      child: _buildScaffold(context),
    );
  }

  Widget _buildScaffold(BuildContext context) {
    final l = context.l10n;
    final cats =
        ref.watch(jobCategoriesProvider).value ?? const <JobCategory>[];
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(
                title: _isEdit ? l.editJobTitle : l.postJobCta,
                actions: [
                  TextButton(onPressed: _preview, child: Text(l.previewJob)),
                ],
              ),
            ),
            Expanded(
              child: Form(
                key: _formKey,
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.lg,
                    0,
                    AppSpacing.lg,
                    AppSpacing.lg,
                  ),
                  children: [
                    // Title + category always visible at the top
                    JzTextField(
                      label: l.fieldJobTitle,
                      controller: _fields.title,
                      validator: (v) =>
                          Validators.isNotBlank(v) ? null : l.valRequired,
                    ),
                    const SizedBox(height: AppSpacing.md),
                    JobDropdown(
                      key: ValueKey(
                        'cat-${_fields.categoryId ?? ''}-${cats.length}',
                      ),
                      label: l.jobCategory,
                      value: cats.any((c) => c.id == _fields.categoryId)
                          ? _fields.categoryId
                          : null,
                      items: {
                        for (final c in cats)
                          c.id: localizedCategory(l, slug: c.slug),
                      },
                      onChanged: (v) => _edit(() => _fields.categoryId = v),
                    ),
                    const SizedBox(height: AppSpacing.md),

                    JobEmploymentSection(fields: _fields, onEdit: _edit),
                    JobRequirementsSection(fields: _fields, onEdit: _edit),
                    JobSalarySection(fields: _fields, onEdit: _edit),
                    JobLocationSection(
                      fields: _fields,
                      onEdit: _edit,
                      pickLocation: _pickLocation,
                    ),
                    JobDescriptionSection(
                      fields: _fields,
                      generating: _generating,
                      generate: _generate,
                    ),
                    JobScreeningSection(fields: _fields, onEdit: _edit),
                    JobResponseSection(fields: _fields, onEdit: _edit),

                    // ── Scheduled publish ────────────────────────────────────
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(l.schedulePublishLabel),
                      subtitle: Text(l.schedulePublishHint),
                      value: _fields.scheduleOn,
                      onChanged: (v) => _edit(() => _fields.scheduleOn = v),
                    ),
                    if (_fields.scheduleOn)
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.event_outlined),
                        title: Text(
                          _fields.publishAt == null
                              ? l.pickDateTime
                              : _fmtPublishAt(_fields.publishAt!.toLocal()),
                        ),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: _pickPublishAt,
                      ),
                    const SizedBox(height: AppSpacing.md),
                    const JobReachCard(),
                  ],
                ),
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
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: _saving ? null : () => _submit('draft'),
                        style: OutlinedButton.styleFrom(
                          shape: const StadiumBorder(),
                          padding: const EdgeInsets.symmetric(
                            vertical: AppSpacing.md,
                          ),
                        ),
                        child: Text(l.saveDraft),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: JzPrimaryButton(
                        label: l.publishJob,
                        hapticOnPress: false,
                        loading: _saving,
                        onPressed: () => _submit('open'),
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
}

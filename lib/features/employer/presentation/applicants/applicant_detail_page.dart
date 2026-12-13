import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/enums/enums.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../applications/data/application_operation_error.dart';
import '../../../applications/domain/application.dart';
import '../../../applications/presentation/util/status_label.dart';
import '../../../applications/presentation/widgets/status_timeline.dart';
import '../../../chat/data/chat_repository.dart';
import '../../../chat/domain/chat_models.dart';
import '../../../profile/data/cv_repository.dart';
import '../../../profile/presentation/edit/util/cv_format.dart';
import '../../../reviews/data/worker_reviews_repository.dart';
import '../../../reviews/domain/worker_review.dart';
import '../../../subscriptions/data/subscription_repository.dart';
import '../../../reviews/presentation/widgets/star_rating_input.dart';
import '../../data/applicants_repository.dart';
import '../../domain/applicant.dart';
import 'widgets/requirement_match_card.dart';

/// Candidate detail with the hiring-pipeline status timeline and an action to
/// move the applicant to the next stage.
class ApplicantDetailPage extends ConsumerStatefulWidget {
  const ApplicantDetailPage({super.key, required this.applicant});

  final Applicant applicant;

  @override
  ConsumerState<ApplicantDetailPage> createState() =>
      _ApplicantDetailPageState();
}

class _ApplicantDetailPageState extends ConsumerState<ApplicantDetailPage> {
  late Applicant _applicant = widget.applicant;
  bool _openingChat = false;

  @override
  void initState() {
    super.initState();
    // "Who viewed my résumé" (0115): one row per company and day.
    ref
        .read(subscriptionRepositoryProvider)
        .logResumeView(widget.applicant.workerId);
  }

  Future<void> _pickStatus() async {
    if (_applicant.status == ApplicationStatus.withdrawn) return;
    final l = context.l10n;
    final picked = await showModalBottomSheet<ApplicationStatus>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
      ),
      builder: (c) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Text(
                l.updateStatusCta,
                style: c.text.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            for (final s in ApplicationStatus.values)
              if (s != ApplicationStatus.withdrawn)
                ListTile(
                  title: Text(applicationStatusLabel(c, s)),
                  trailing: _applicant.status == s
                      ? Icon(Icons.check_rounded, color: c.colors.primary)
                      : null,
                  onTap: () => Navigator.pop(c, s),
                ),
            const SizedBox(height: AppSpacing.sm),
          ],
        ),
      ),
    );
    if (picked == null || picked == _applicant.status) return;
    // Rejecting and hiring end the application — the candidate is told at
    // once and can no longer withdraw — so a slip of the thumb in the sheet
    // must not do it alone.
    if (picked == ApplicationStatus.rejected ||
        picked == ApplicationStatus.hired) {
      if (!mounted) return;
      final label = applicationStatusLabel(context, picked);
      final ok = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(l.statusChangeConfirmTitle(label)),
          content: Text(l.statusChangeConfirmBody),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(c).pop(false),
              child: Text(l.cancel),
            ),
            TextButton(
              onPressed: () => Navigator.of(c).pop(true),
              child: Text(l.statusChangeConfirmCta),
            ),
          ],
        ),
      );
      if (ok != true || !mounted) return;
    }
    try {
      await ref
          .read(applicantsRepositoryProvider)
          .updateStatus(_applicant.id, picked);
    } on PostgrestException catch (e) {
      if (!mounted) return;
      final err = classifyApplicationOperationError(e);
      if (err == ApplicationOperationError.alreadyWithdrawn) {
        ref.invalidate(allApplicantsProvider);
        ref.invalidate(jobApplicantsProvider(_applicant.jobId));
        setState(() {
          _applicant = _applicant.copyWith(status: ApplicationStatus.withdrawn);
        });
        showErrorSnack(context, context.l10n.applicationAlreadyWithdrawn);
      } else {
        showErrorSnack(context, localizedError(context, e));
      }
      return;
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
      return;
    }
    ref.invalidate(allApplicantsProvider);
    ref.invalidate(jobApplicantsProvider(_applicant.jobId));
    ref.invalidate(applicantHistoryProvider(_applicant.id));
    if (!mounted) return;
    setState(() {
      _applicant = _applicant.copyWith(
        status: picked,
        history: [
          ..._applicant.history,
          StatusEvent(status: picked, changedAt: DateTime.now()),
        ],
      );
    });
    showInfoSnack(context, context.l10n.statusUpdatedToast);
  }

  /// Opens a chat with the candidate. Provisions a REAL direct conversation
  /// (the candidate's seeker profile id is `Applicant.workerId`), then navigates
  /// to it — never a synthetic id, so the first message survives the FK/RLS
  /// check. Offline this resolves to a deterministic mock thread.
  Future<void> _message() async {
    if (_openingChat) return;
    final a = _applicant;
    setState(() => _openingChat = true);
    String conversationId;
    try {
      conversationId = await ref
          .read(chatRepositoryProvider)
          .getOrCreateDirectConversation(a.workerId);
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
      return;
    } finally {
      if (mounted) setState(() => _openingChat = false);
    }
    if (!mounted) return;
    context.push(
      Routes.chatDetail(conversationId),
      extra: Conversation(
        id: conversationId,
        title: a.name,
        avatarUrl: a.avatarUrl,
        subtitle: a.jobTitle,
      ),
    );
  }

  Future<void> _rateWorker() async {
    final l = context.l10n;
    var rating = 5;
    var reliability = 5;
    final note = TextEditingController();
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
      ),
      builder: (c) => Padding(
        padding: EdgeInsets.only(
          left: AppSpacing.lg,
          right: AppSpacing.lg,
          top: AppSpacing.lg,
          bottom: MediaQuery.of(c).viewInsets.bottom + AppSpacing.lg,
        ),
        child: StatefulBuilder(
          builder: (c, setSheet) => Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                l.rateWorker,
                style: context.text.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Text(l.ratingQuality, style: context.text.labelLarge),
              StarRatingInput(
                rating: rating,
                onChanged: (v) => setSheet(() => rating = v),
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(l.reliability, style: context.text.labelLarge),
              StarRatingInput(
                rating: reliability,
                onChanged: (v) => setSheet(() => reliability = v),
              ),
              const SizedBox(height: AppSpacing.md),
              JzTextField(
                controller: note,
                hint: l.reviewNoteHint,
                maxLines: 3,
                minLines: 2,
              ),
              const SizedBox(height: AppSpacing.lg),
              JzPrimaryButton(
                label: l.submit,
                onPressed: () => Navigator.pop(c, true),
              ),
            ],
          ),
        ),
      ),
    );
    if (saved == true) {
      try {
        await ref
            .read(workerReviewsRepositoryProvider)
            .submit(
              WorkerReview(
                workerId: _applicant.workerId,
                jobId: _applicant.jobId,
                rating: rating,
                reliability: reliability,
                body: note.text.trim().isEmpty ? null : note.text.trim(),
              ),
            );
        ref.invalidate(workerReputationProvider(_applicant.workerId));
        if (mounted) showInfoSnack(context, l.reviewThanks);
      } catch (e) {
        if (mounted) showErrorSnack(context, localizedError(context, e));
      }
    }
    note.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final a = _applicant;
    final statusColor = applicationStatusColor(context, a.status);
    final canUpdateStatus = a.status != ApplicationStatus.withdrawn;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: a.name),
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
                  Center(
                    child: Column(
                      children: [
                        CircleAvatar(
                          radius: 36,
                          backgroundColor: colors.surfaceVariant,
                          child: Text(
                            a.name.isEmpty
                                ? '?'
                                : a.name.substring(0, 1).toUpperCase(),
                            style: context.text.headlineSmall?.copyWith(
                              color: colors.primary,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        Text(
                          a.name,
                          style: context.text.titleLarge?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        if (a.headline != null)
                          Text(
                            a.headline!,
                            style: context.text.bodyMedium?.copyWith(
                              color: colors.textSecondary,
                            ),
                          ),
                        const SizedBox(height: AppSpacing.sm),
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
                            applicationStatusLabel(context, a.status),
                            style: context.text.labelLarge?.copyWith(
                              color: statusColor,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        Consumer(
                          builder: (c, ref, _) {
                            final rep = ref
                                .watch(workerReputationProvider(a.workerId))
                                .value;
                            if (rep == null || !rep.hasReviews) {
                              return const SizedBox.shrink();
                            }
                            return Padding(
                              padding: const EdgeInsets.only(
                                top: AppSpacing.sm,
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.shield_outlined,
                                    size: 16,
                                    color: colors.primary,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    '${rep.reliabilityScore}/100 · '
                                    '${rep.reviewCount}',
                                    style: context.text.bodySmall?.copyWith(
                                      color: colors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  _AppliedFor(jobTitle: a.jobTitle),
                  RequirementMatchCard(jobId: a.jobId, profileId: a.workerId),
                  const SizedBox(height: AppSpacing.md),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: OutlinedButton.icon(
                      onPressed: _rateWorker,
                      icon: const Icon(Icons.star_outline_rounded, size: 18),
                      label: Text(l.rateWorker),
                      style: OutlinedButton.styleFrom(
                        shape: const StadiumBorder(),
                      ),
                    ),
                  ),
                  if (a.skills.isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.xl),
                    Text(
                      l.applicantSkillsLabel,
                      style: context.text.titleSmall,
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Wrap(
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.xs,
                      children: [for (final s in a.skills) _Chip(s)],
                    ),
                  ],
                  _Experiences(profileId: a.workerId),
                  _Educations(profileId: a.workerId),
                  _Certifications(profileId: a.workerId),
                  if (a.coverLetter != null && a.coverLetter!.isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.xl),
                    Text(l.applicantCoverLabel, style: context.text.titleSmall),
                    const SizedBox(height: AppSpacing.sm),
                    Text(
                      a.coverLetter!,
                      style: context.text.bodyMedium?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ],
                  if (a.screeningQA.isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.xl),
                    Text(l.screeningSection, style: context.text.titleSmall),
                    const SizedBox(height: AppSpacing.sm),
                    for (final qa in a.screeningQA)
                      Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              qa.question,
                              style: context.text.bodyMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            Text(
                              qa.answer == 'yes'
                                  ? l.yes
                                  : qa.answer == 'no'
                                  ? l.no
                                  : qa.answer,
                              style: context.text.bodyMedium?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                  const SizedBox(height: AppSpacing.xl),
                  Text(l.statusTimelineTitle, style: context.text.titleSmall),
                  const SizedBox(height: AppSpacing.md),
                  // The live history; the in-memory one (offline, or the
                  // step just taken) while it loads or if the read fails.
                  StatusTimeline(
                    events: switch (ref.watch(applicantHistoryProvider(a.id))) {
                      AsyncData(:final value) when value.isNotEmpty => value,
                      _ => a.history,
                    },
                  ),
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
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _openingChat ? null : _message,
                        style: OutlinedButton.styleFrom(
                          shape: const StadiumBorder(),
                          padding: const EdgeInsets.symmetric(
                            vertical: AppSpacing.md,
                          ),
                          side: BorderSide(color: context.colors.border),
                        ),
                        icon: _openingChat
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(
                                Icons.chat_bubble_outline_rounded,
                                size: 18,
                              ),
                        label: Text(l.messageCandidate),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: JzPrimaryButton(
                        label: l.updateStatusCta,
                        onPressed: canUpdateStatus ? _pickStatus : null,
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

class _AppliedFor extends StatelessWidget {
  const _AppliedFor({required this.jobTitle});
  final String jobTitle;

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
          Icon(Icons.work_outline_rounded, color: colors.primary, size: 22),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  context.l10n.appliedForLabel,
                  style: context.text.labelSmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
                Text(
                  jobTitle,
                  style: context.text.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip(this.label);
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

/// The candidate's certifications, with the scan attached to each.
///
/// A welding ticket or a forklift licence is the whole basis for hiring in most
/// of these categories, and the seeker can attach the document itself (0077).
/// The web applicant screen has shown it since; on mobile — where an employer
/// in this market is far more likely to be reviewing — the section did not
/// exist at all, so an uploaded certificate was invisible to the one person it
/// was uploaded for.
///
/// Renders nothing at all while loading, on error, or when the candidate has
/// no certifications: this sits among optional sections, and an employer
/// scanning a list is not served by a spinner or an error where a heading
/// would be.
class _Certifications extends ConsumerWidget {
  const _Certifications({required this.profileId});
  final String profileId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (profileId.isEmpty) return const SizedBox.shrink();
    final items = ref.watch(applicantCertificationsProvider(profileId)).value;
    if (items == null || items.isEmpty) return const SizedBox.shrink();
    final l = context.l10n;
    final colors = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: AppSpacing.xl),
        Text(l.sectionCertifications, style: context.text.titleSmall),
        const SizedBox(height: AppSpacing.sm),
        for (final c in items)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: colors.surfaceVariant,
                borderRadius: BorderRadius.circular(AppRadius.md),
                border: Border.all(color: colors.cardBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    c.name,
                    style: context.text.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  Builder(
                    builder: (context) {
                      final sub = <String?>[
                        c.issuer,
                        if (c.issuedDate != null)
                          periodText(context, c.issuedDate, null),
                      ].where((s) => s != null && s.isNotEmpty).join(' • ');
                      if (sub.isEmpty) return const SizedBox.shrink();
                      return Text(
                        sub,
                        style: context.text.bodySmall?.copyWith(
                          color: colors.textSecondary,
                        ),
                      );
                    },
                  ),
                  if (c.hasFile)
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton.icon(
                        onPressed: () => _open(context, ref, c.filePath!),
                        icon: const Icon(Icons.description_outlined, size: 18),
                        label: Text(l.certificateFileView),
                        style: TextButton.styleFrom(
                          padding: EdgeInsets.zero,
                          minimumSize: const Size(0, 32),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  /// The bucket is private; 0077 lets a recruiter the candidate applied to read
  /// it, so the URL is signed on demand rather than stored anywhere.
  Future<void> _open(BuildContext context, WidgetRef ref, String path) async {
    final url = await ref.read(cvRepositoryProvider).certificateFileUrl(path);
    if (!context.mounted) return;
    if (url == null ||
        !await launchUrl(
          Uri.parse(url),
          mode: LaunchMode.externalApplication,
        )) {
      if (context.mounted) showErrorSnack(context, context.l10n.errUnknown);
    }
  }
}

/// One entry in a CV section — a bold line, an optional grey line under it,
/// and the candidate's own description if they wrote one. Shared by the
/// experience and education sections so the two read as one list.
class _CvEntry extends StatelessWidget {
  const _CvEntry({required this.title, this.subtitle, this.detail});
  final String title;
  final String? subtitle;
  final String? detail;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final sub = subtitle ?? '';
    final body = detail ?? '';
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: colors.surfaceVariant,
          borderRadius: BorderRadius.circular(AppRadius.md),
          border: Border.all(color: colors.cardBorder),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: context.text.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            if (sub.isNotEmpty)
              Text(
                sub,
                style: context.text.bodySmall?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
            if (body.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.xs),
                child: Text(body, style: context.text.bodySmall),
              ),
          ],
        ),
      ),
    );
  }
}

/// Heading + entries, or nothing at all. Same rule as [_Certifications]: an
/// employer working through a queue is not served by a spinner or an error
/// where a heading would be, so a section only exists once it has content.
class _CvSection extends StatelessWidget {
  const _CvSection({required this.title, required this.children});
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    if (children.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: AppSpacing.xl),
        Text(title, style: context.text.titleSmall),
        const SizedBox(height: AppSpacing.sm),
        ...children,
      ],
    );
  }
}

/// The candidate's work history.
///
/// Until now the applicant screen showed skills, a cover letter and screening
/// answers — never where the person had actually worked. An employer deciding
/// on a driver or a welder from their phone was choosing without the one thing
/// the résumé is mostly made of; the web applicant screen has always had it.
class _Experiences extends ConsumerWidget {
  const _Experiences({required this.profileId});
  final String profileId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (profileId.isEmpty) return const SizedBox.shrink();
    final items = ref.watch(applicantExperiencesProvider(profileId)).value;
    if (items == null || items.isEmpty) return const SizedBox.shrink();
    return _CvSection(
      title: context.l10n.sectionExperience,
      children: [
        for (final e in items)
          _CvEntry(
            title: e.title,
            // Same shape the seeker sees on their own profile, so an employer
            // and a candidate are reading the identical entry.
            subtitle: <String?>[
              e.companyName,
              periodText(context, e.startDate, e.endDate, current: e.isCurrent),
            ].where((s) => s != null && s.isNotEmpty).join(' • '),
            detail: e.description,
          ),
      ],
    );
  }
}

/// The candidate's education.
class _Educations extends ConsumerWidget {
  const _Educations({required this.profileId});
  final String profileId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (profileId.isEmpty) return const SizedBox.shrink();
    final items = ref.watch(applicantEducationsProvider(profileId)).value;
    if (items == null || items.isEmpty) return const SizedBox.shrink();
    return _CvSection(
      title: context.l10n.sectionEducation,
      children: [
        for (final e in items)
          _CvEntry(
            title: e.school,
            subtitle: <String>[
              <String?>[
                e.degree,
                e.field,
              ].where((s) => s != null && s.isNotEmpty).join(', '),
              periodText(context, e.startDate, e.endDate),
            ].where((s) => s.isNotEmpty).join(' • '),
            detail: e.description,
          ),
      ],
    );
  }
}

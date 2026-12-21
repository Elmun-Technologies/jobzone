import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/utils/figures.dart';
import '../../../../core/utils/web_links.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/report_content_dialog.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../commute/presentation/commute_strip.dart';
import '../../../employer/data/employer_plan_repository.dart';
import '../../application/bookmarks_controller.dart';
import '../../domain/job.dart';
import '../category_label.dart';
import '../category_photo.dart';
import '../util/job_labels.dart';
import 'job_card.dart' show JobCompanyLogo;

class JobDetailHeader extends ConsumerWidget {
  const JobDetailHeader({super.key, required this.job, required this.preview});
  final bool preview;
  final Job job;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.colors;
    final l = context.l10n;
    final bookmarked =
        !preview &&
        (ref.watch(bookmarksControllerProvider).value?.contains(job.id) ??
            false);
    final topPad = MediaQuery.of(context).padding.top;
    final photo = job.categoryName == null
        ? null
        : categoryPhoto(job.categoryName!);

    final header = Container(
      width: double.infinity,
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        topPad + AppSpacing.md,
        AppSpacing.lg,
        AppSpacing.lg,
      ),
      child: Column(
        children: [
          Row(
            children: [
              JzCircleButton(
                icon: Icons.arrow_back_rounded,
                semanticLabel: MaterialLocalizations.of(
                  context,
                ).backButtonTooltip,
                onTap: () => Navigator.of(context).maybePop(),
              ),
              const Spacer(),
              if (!preview) ...[
                JzCircleButton(
                  icon: bookmarked
                      ? Icons.bookmark_rounded
                      : Icons.bookmark_border_rounded,
                  semanticLabel: bookmarked ? l.removeBookmark : l.addBookmark,
                  onTap: () async {
                    final ok = await ref
                        .read(bookmarksControllerProvider.notifier)
                        .toggle(job.id);
                    if (!ok && context.mounted) {
                      showErrorSnack(context, l.errUnknown);
                    }
                  },
                ),
                const SizedBox(width: AppSpacing.sm),
                JzCircleButton(
                  icon: Icons.share_outlined,
                  semanticLabel: l.copyJobLink,
                  // Copy the job's public web URL to the clipboard. `share_plus`
                  // would open the OS share sheet but adds ~200KB to the AAB for
                  // one feature; the copy-and-toast pattern is the standard
                  // Uzbek app UX (Telegram / OLX / hh.uz all do this) and works
                  // identically on iOS + Android + web.
                  onTap: () async {
                    final url = jobWebUrl(
                      job.id,
                      Localizations.localeOf(context).languageCode,
                    );
                    await Clipboard.setData(ClipboardData(text: url));
                    if (context.mounted) {
                      ScaffoldMessenger.of(context)
                        ..hideCurrentSnackBar()
                        ..showSnackBar(SnackBar(content: Text(l.linkCopied)));
                    }
                  },
                ),
                const SizedBox(width: AppSpacing.sm),
                JzCircleButton(
                  icon: Icons.flag_outlined,
                  semanticLabel: l.reportTitle,
                  onTap: () => showReportContentDialog(
                    context,
                    targetType: 'job',
                    targetId: job.id,
                  ),
                ),
              ],
            ],
          ),
          // With a photo of the trade behind, the title drops onto its graded
          // bottom edge.
          SizedBox(height: photo == null ? AppSpacing.lg : 112),
          // Who and what, left-aligned like a document: logo, title,
          // company, place.
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              JobCompanyLogo(
                name: job.companyName,
                url: job.companyLogoUrl,
                size: 56,
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      job.title,
                      style: context.text.headlineMedium?.copyWith(
                        height: 1.12,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            job.companyName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.text.bodyMedium?.copyWith(
                              color: colors.textSecondary,
                            ),
                          ),
                        ),
                        if (job.companyVerified) ...[
                          const SizedBox(width: 4),
                          const JzTrustBadge(kind: JzTrustKind.employer),
                        ],
                      ],
                    ),
                    if (job.companyId.isNotEmpty &&
                        ref
                                .watch(premiumEmployerProvider(job.companyId))
                                .value ==
                            true) ...[
                      const SizedBox(height: 4),
                      const _PremiumEmployerChip(),
                    ],
                    if (job.locationText.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(top: 1),
                            child: Icon(
                              Icons.location_on_outlined,
                              size: 15,
                              color: colors.textSecondary,
                            ),
                          ),
                          const SizedBox(width: 3),
                          Flexible(
                            child: Text(
                              job.locationText,
                              style: context.text.bodySmall?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.lg),
          // The pay: the page's one big figure, whole, never cut.
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: _HeaderSalary(job: job),
          ),
          // How far, and how to get there — the commute is the decision.
          if (job.lat != null && job.lng != null) ...[
            const SizedBox(height: AppSpacing.md),
            CommuteStrip(lat: job.lat, lng: job.lng),
          ],
        ],
      ),
    );
    if (photo == null) return header;
    final bg = colors.background;
    return Stack(
      children: [
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          height: topPad + 230,
          child: Stack(
            fit: StackFit.expand,
            children: [
              Image.asset(
                photo,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const SizedBox.shrink(),
              ),
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    stops: const [0, 0.3, 1],
                    colors: [
                      bg.withValues(alpha: 0.45),
                      bg.withValues(alpha: 0.1),
                      bg,
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        header,
      ],
    );
  }
}

/// The pay in the header: large, with the period as a lighter suffix.
class _HeaderSalary extends StatelessWidget {
  const _HeaderSalary({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final l = context.l10n;
    final salary = job.salaryText;
    if (salary == null || salary.isEmpty) {
      return Text(
        l.mapSalaryNegotiable,
        style: context.text.titleMedium?.copyWith(
          color: colors.textSecondary,
          fontWeight: FontWeight.w700,
        ),
      );
    }
    final period = salaryPeriodLabel(context, job.salaryPeriod);
    return Text.rich(
      TextSpan(
        text: keepFiguresTogether(salary),
        style: context.text.headlineSmall?.copyWith(
          color: colors.textPrimary,
          fontWeight: FontWeight.w800,
          letterSpacing: -0.4,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
        children: [
          if (period != null)
            TextSpan(
              text: ' $period',
              style: context.text.bodyMedium?.copyWith(
                color: colors.textSecondary,
                fontWeight: FontWeight.w500,
                letterSpacing: 0,
              ),
            ),
        ],
      ),
    );
  }
}

/// The job at a glance: label over value in quiet white cells, two to a
/// row, then the shift and accessibility facts as plain ticks. The same
/// facts the web page shows, in the same order.
class JobFacts extends StatelessWidget {
  const JobFacts({super.key, required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final cells = <(String, String)>[
      if (job.categoryName != null)
        (l.jobCategory, localizedCategory(l, name: job.categoryName)),
      if (jobTypeLabel(context, job.jobType) case final v?) (l.fieldJobType, v),
      if (workingModelLabel(context, job.workingModel) case final v?)
        (l.fieldWorkingModel, v),
      if (experienceLabel(context, job.experienceLevel) case final v?)
        (l.fieldLevel, v),
      if (schedulePatternLabel(context, job.schedulePattern) case final v?)
        (l.fieldSchedulePattern, v),
      if (payoutFrequencyLabel(context, job.payoutFrequency) case final v?)
        (l.payoutFreqLabel, v),
    ];
    final ticks = [
      if (job.nightShift) l.fieldNightShift,
      if (job.womenFriendly) l.fieldWomenFriendly,
      if (job.disabilityFriendly) l.fieldDisabilityFriendly,
    ];
    Widget cell((String, String) c) => Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm + 2,
      ),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            c.$1,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: context.text.labelSmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            c.$2,
            style: context.text.titleSmall?.copyWith(
              color: colors.textPrimary,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        0,
      ),
      child: JzFadeSlideIn(
        dy: 12,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (var i = 0; i < cells.length; i += 2) ...[
              if (i > 0) const SizedBox(height: AppSpacing.sm),
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(child: cell(cells[i])),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: i + 1 < cells.length
                          ? cell(cells[i + 1])
                          : const SizedBox.shrink(),
                    ),
                  ],
                ),
              ),
            ],
            if (ticks.isNotEmpty) ...[
              const SizedBox(height: AppSpacing.md),
              Wrap(
                spacing: AppSpacing.lg,
                runSpacing: AppSpacing.xs,
                children: [
                  for (final t in ticks)
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.check_rounded,
                          size: 18,
                          color: colors.textPrimary,
                        ),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            t,
                            style: context.text.bodyMedium?.copyWith(
                              color: colors.textPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// «Premium ish beruvchi»: the company's owner is on a Pro plan (0118).
class _PremiumEmployerChip extends StatelessWidget {
  const _PremiumEmployerChip();

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: colors.primary,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.workspace_premium_rounded,
            size: 14,
            color: colors.onPrimary,
          ),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              context.l10n.premiumEmployerBadge,
              overflow: TextOverflow.ellipsis,
              style: context.text.labelSmall?.copyWith(
                color: colors.onPrimary,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

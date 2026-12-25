import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/enums/enums.dart';
import '../../commute/presentation/commute_badge.dart';
import '../../feed/application/for_you_providers.dart';
import '../../feed/domain/for_you.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/presentation/util/job_labels.dart';
import '../../jobs/presentation/widgets/job_card.dart';
import '../application/search_controller.dart';

/// Height of the map carousel's cards: three short lines, grown with the
/// reader's text size. Small enough that the map stays the screen on a
/// 320×568 phone — the full [JobCard] (330) covered it there.
double mapJobCardHeight(BuildContext context) =>
    MediaQuery.textScalerOf(context).scale(124);

/// The map's own job card: who, how much, how far — the three things a
/// seeker decides on while looking at pins. [selected] marks the card whose
/// pin the map is centred on. Tapping opens the vacancy.
class MapJobCard extends ConsumerWidget {
  const MapJobCard({super.key, required this.job, this.selected = false});

  final Job job;
  final bool selected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.colors;
    final estimate =
        job.sourceName != null ||
        job.lat == null ||
        job.lng == null ||
        (job.lat == 0 && job.lng == 0);
    final meta = [
      if (estimate) context.l10n.mapEstimated,
      ?jobTypeLabel(context, job.jobType),
      ?schedulePatternLabel(context, job.schedulePattern),
      if (job.locationText.isNotEmpty) job.locationText,
    ];
    return JzPressable(
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOutCubic,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: colors.surface,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(
            color: selected ? colors.primary : colors.border,
            width: selected ? 2 : 1,
          ),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: selected ? 0.16 : 0.08),
              blurRadius: selected ? 20 : 12,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: () {
              ref
                  .read(interestsProvider.notifier)
                  .record(job.categoryName, ForYou.view);
              context.push(Routes.jobDetails(job.id));
            },
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      JobCompanyLogo(
                        name: job.companyName,
                        url: job.companyLogoUrl,
                        glow: job.tierGlowLogo,
                        size: 36,
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              job.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: context.text.titleSmall?.copyWith(
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            Text(
                              employerLabel(context, job),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: context.text.bodySmall?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: Alignment.centerLeft,
                          child: Text(
                            jobSalaryLabel(context, job),
                            maxLines: 1,
                            style: context.text.titleSmall?.copyWith(
                              fontWeight: FontWeight.w800,
                              color: job.salaryText == null
                                  ? colors.textSecondary
                                  : colors.textPrimary,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.xs),
                      if (!estimate) CommuteBadge(lat: job.lat, lng: job.lng),
                    ],
                  ),
                  if (meta.isNotEmpty)
                    Text(
                      meta.join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.text.labelSmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Contract-type tabs filter both pins and list, independently of the
/// rate mode. A set of several
/// types chosen in the full filter shows no tab as active.
class JobTypeTabs extends ConsumerWidget {
  const JobTypeTabs({super.key, this.floating = false});

  /// Over the map: one white bar with the tabs inside it (the active one
  /// in ink), so it reads above the tiles without a row of loose pills.
  final bool floating;

  static const _types = [
    JobType.fullTime,
    JobType.partTime,
    JobType.temporary,
    JobType.rotational,
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Rebuilds with the results, which every filter change refreshes.
    ref.watch(searchControllerProvider);
    final ctrl = ref.read(searchControllerProvider.notifier);
    final chosen = ctrl.filters.jobTypes;
    final l = context.l10n;

    void pick(String? wire) => ctrl.applyFilters(
      ctrl.filters.copyWith(jobTypes: wire == null ? const {} : {wire}),
    );

    final tabs = <(String?, String)>[
      (null, l.categoryAll),
      for (final t in _types) (t.wire, jobTypeLabel(context, t.wire) ?? t.wire),
    ];
    final list = ListView.separated(
      scrollDirection: Axis.horizontal,
      // No vertical padding: each tab fills the bar's height, so the whole
      // 48dp band is its tap target while the drawn pill stays slim.
      padding: floating
          ? const EdgeInsets.symmetric(horizontal: 4)
          : const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      itemCount: tabs.length,
      separatorBuilder: (_, _) => SizedBox(width: floating ? 2 : AppSpacing.sm),
      itemBuilder: (context, i) {
        final (wire, label) = tabs[i];
        final active = wire == null
            ? chosen.isEmpty
            : chosen.length == 1 && chosen.contains(wire);
        return _TypePill(
          label: label,
          active: active,
          floating: floating,
          onTap: () => pick(wire),
        );
      },
    );
    if (!floating) {
      return SizedBox(
        height: MediaQuery.textScalerOf(context).scale(40) + 8,
        child: list,
      );
    }
    // Over the map: one quiet white bar holding the tabs (the active one in
    // ink), not a row of separate floating pills.
    final colors = context.colors;
    return Container(
      height: MediaQuery.textScalerOf(context).scale(36) + 12,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.pill),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.10),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: list,
    );
  }
}

class _TypePill extends StatelessWidget {
  const _TypePill({
    required this.label,
    required this.active,
    required this.floating,
    required this.onTap,
  });

  final String label;
  final bool active;
  final bool floating;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final fg = active ? colors.surface : colors.textPrimary;
    // The drawn pill is inset from the bar; the band around it still takes
    // the tap (and is what a screen reader reports), so the target is the
    // full 48dp height.
    return Semantics(
      button: true,
      selected: active,
      label: label,
      onTap: onTap,
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: floating ? 6 : 4),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            curve: Curves.easeOutCubic,
            decoration: BoxDecoration(
              color: active
                  ? colors.textPrimary
                  : floating
                  ? Colors.transparent
                  : colors.surface,
              borderRadius: BorderRadius.circular(AppRadius.pill),
              border: floating
                  ? null
                  : Border.all(
                      color: active ? colors.textPrimary : colors.border,
                    ),
            ),
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                customBorder: const StadiumBorder(),
                onTap: onTap,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.md,
                  ),
                  child: Center(
                    child: Text(
                      label,
                      style: context.text.labelLarge?.copyWith(
                        color: floating && !active ? colors.textSecondary : fg,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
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

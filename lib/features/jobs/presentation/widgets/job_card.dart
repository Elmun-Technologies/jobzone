import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../commute/application/home_point_controller.dart';
import '../../../commute/presentation/commute_badge.dart';
import '../../../feed/application/for_you_providers.dart';
import '../../../feed/domain/for_you.dart';
import '../../application/bookmarks_controller.dart';
import '../../application/dismissed_controller.dart';
import '../../domain/job.dart';
import '../util/job_labels.dart';
import 'bookmark_confirm_sheet.dart';
import 'quick_apply_button.dart';

/// Job summary card used across Home, See-all, Bookmarks and Search: logo,
/// title and company with the bookmark/archive toggles; then the pay, one
/// quiet meta line (distance from home first) and a footer with the one-tap
/// [QuickApplyButton] in ink. Tapping opens details.
/// Pass [width] to use it inside a horizontal carousel.
class JobCard extends ConsumerWidget {
  const JobCard({super.key, required this.job, this.width});

  final Job job;
  final double? width;

  /// The listing tier as a quiet label after the company name: a small volt
  /// dot and the tier's name in ink, never a neon badge.
  Widget? _tierLabel(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final name = job.tierStandout
        ? (job.boostKind == 'premium' ? l.tierPremiumName : 'TOP')
        : job.tierGlowLogo
        ? l.tierBrandName
        : null;
    if (name == null) return null;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 6,
          height: 6,
          decoration: BoxDecoration(
            color: colors.gold,
            shape: BoxShape.circle,
            border: Border.all(
              color: colors.textPrimary.withValues(alpha: 0.2),
              width: 0.5,
            ),
          ),
        ),
        const SizedBox(width: 4),
        Flexible(
          child: Text(
            name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: context.text.labelSmall?.copyWith(
              color: colors.textPrimary,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final bookmarked =
        ref.watch(bookmarksControllerProvider).value?.contains(job.id) ?? false;
    final dismissed =
        ref.watch(dismissedControllerProvider).value?.contains(job.id) ?? false;
    final hasDistance =
        ref.watch(homePointProvider)?.kmTo(job.lat, job.lng) != null;

    // Location + working conditions collapse into one dotted meta line — the
    // old separate location row + three-chip Wrap could run to two lines and
    // stretch the card.
    final meta = <String>[
      if (job.locationText.isNotEmpty) job.locationText,
      ?jobTypeLabel(context, job.jobType),
      // On-site is the blue-collar default — only a remote/hybrid model is
      // worth a slot in the one-line meta (the web card does the same).
      if (job.workingModel != 'onsite')
        ?workingModelLabel(context, job.workingModel),
      ?experienceLabel(context, job.experienceLevel),
    ];

    // JzPressable: the whole card eases down slightly while pressed — tactile
    // feedback on the app's most-tapped surface (raw Listener, so it never
    // steals the InkWell's tap or the toggles' taps).
    final tierLabel = _tierLabel(context);
    // Only reachable from the saved list, whose reader (0080) deliberately
    // keeps vacancies that have left the market. Saying so is the whole point
    // of keeping them: a card that just vanished told the seeker nothing.
    final closed = job.status != 'open';
    return JzPressable(
      child: Container(
        width: width,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: colors.surface,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          // A paid listing gets a slightly firmer hairline, not a glow.
          border: Border.all(
            color: job.tierStandout || job.tierGlowLogo
                ? colors.textPrimary.withValues(alpha: 0.18)
                : colors.border,
          ),
          // A soft lift so the card reads as tappable (no-op in dark, where the
          // border carries separation instead).
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.05),
              blurRadius: 14,
              offset: const Offset(0, 6),
            ),
          ],
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            // A closed vacancy is not in `job_feed` for anyone but its owner,
            // so opening it would land on the empty-search screen — the dead
            // end #331 removed from the applications screen. Only the saved
            // list can show one (every other list reads job_feed), and there
            // the record is the point, not the link.
            onTap: closed
                ? null
                : () {
                    ref
                        .read(interestsProvider.notifier)
                        .record(job.categoryName, ForYou.view);
                    context.push(Routes.jobDetails(job.id));
                  },
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      JobCompanyLogo(
                        name: job.companyName,
                        url: job.companyLogoUrl,
                        size: 48,
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              job.title,
                              style: context.text.titleMedium?.copyWith(
                                fontWeight: FontWeight.w700,
                                height: 1.25,
                              ),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                            const SizedBox(height: 2),
                            Wrap(
                              spacing: AppSpacing.sm,
                              runSpacing: 2,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Flexible(
                                      child: Text(
                                        closed
                                            ? '${job.companyName} · ${l.positionClosed}'
                                            : job.companyName,
                                        style: context.text.bodySmall?.copyWith(
                                          color: colors.textSecondary,
                                        ),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    if (job.companyVerified) ...[
                                      const SizedBox(width: 4),
                                      const JzTrustBadge(
                                        kind: JzTrustKind.employer,
                                      ),
                                    ],
                                  ],
                                ),
                                ?tierLabel,
                              ],
                            ),
                          ],
                        ),
                      ),
                      _IconToggle(
                        active: bookmarked,
                        activeIcon: Icons.bookmark_rounded,
                        inactiveIcon: Icons.bookmark_border_rounded,
                        activeColor: colors.textPrimary,
                        semanticLabel: bookmarked
                            ? l.removeBookmark
                            : l.addBookmark,
                        onTap: () async {
                          final notifier = ref.read(
                            bookmarksControllerProvider.notifier,
                          );
                          if (!bookmarked) {
                            final ok = await notifier.toggle(job.id);
                            if (ok) {
                              ref
                                  .read(interestsProvider.notifier)
                                  .record(job.categoryName, ForYou.save);
                            }
                            if (!ok && context.mounted) {
                              showErrorSnack(context, l.errUnknown);
                            }
                            return;
                          }
                          final remove = await showRemoveBookmarkSheet(
                            context,
                            job,
                          );
                          if (remove == true) {
                            final ok = await notifier.toggle(job.id);
                            if (!ok && context.mounted) {
                              showErrorSnack(context, l.errUnknown);
                            }
                          }
                        },
                      ),
                      _IconToggle(
                        active: dismissed,
                        activeIcon: Icons.archive_rounded,
                        inactiveIcon: Icons.archive_outlined,
                        activeColor: colors.textPrimary,
                        size: 20,
                        semanticLabel: dismissed
                            ? l.jobDismissed
                            : l.dismissJob,
                        onTap: () async {
                          final ok = await ref
                              .read(dismissedControllerProvider.notifier)
                              .toggle(job.id);
                          // Archiving says "not this trade" — unless it is
                          // the un-archive tap.
                          if (ok && !dismissed) {
                            ref
                                .read(interestsProvider.notifier)
                                .record(job.categoryName, ForYou.dismiss);
                          }
                          if (!ok && context.mounted) {
                            showErrorSnack(context, l.errUnknown);
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  // The pay first: the number a seeker decides on.
                  _Salary(job: job),
                  if (meta.isNotEmpty || hasDistance) ...[
                    const SizedBox(height: AppSpacing.xs),
                    // Distance from home leads the meta line: for a commute-
                    // first seeker it is the first thing to decide on.
                    _MetaLine(
                      lead: hasDistance
                          ? CommuteBadge(
                              plain: true,
                              lat: job.lat,
                              lng: job.lng,
                            )
                          : null,
                      parts: meta,
                    ),
                  ],
                  const SizedBox(height: AppSpacing.md),
                  Divider(color: colors.border, height: 1),
                  const SizedBox(height: AppSpacing.md),
                  Row(
                    children: [
                      Expanded(
                        child: job.applicantsCount > 0
                            ? Text(
                                '${job.applicantsCount} ${l.applicants}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: context.text.labelSmall?.copyWith(
                                  color: colors.textSecondary,
                                ),
                              )
                            : const SizedBox.shrink(),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      // Capped and scaled down only past the cap: with large
                      // text on a narrow card the pill alone was wider than
                      // the row.
                      // An imported vacancy (0107) is applied for at its
                      // source: its page says where.
                      if (!closed && !job.isImported)
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 170),
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerRight,
                            child: QuickApplyButton(job: job, pill: true),
                          ),
                        ),
                    ],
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

/// Horizontal, equal-height row of [JobCard]s for the Home strips.
///
/// Uses `IntrinsicHeight` so the row is exactly as tall as its tallest card and
/// every card stretches to match — the old fixed-height (`SizedBox(height:220)`
/// + horizontal `ListView`) clipped boosted / two-line-tag cards, producing the
/// "RenderFlex overflowed" stripes. Meant for short lists (suggested /
/// recommended); it builds all children eagerly, so it is not used for the
/// potentially-long Explore result carousel.
class JobCardCarousel extends StatelessWidget {
  const JobCardCarousel({
    super.key,
    required this.jobs,
    this.cardWidth = 300,
    this.padding,
  });

  final List<Job> jobs;
  final double cardWidth;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: padding,
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (var i = 0; i < jobs.length; i++) ...[
              if (i > 0) const SizedBox(width: AppSpacing.md),
              // Staggered entrance (capped so late cards don't lag behind).
              JzFadeSlideIn(
                delay: Duration(milliseconds: 70 * (i < 5 ? i : 5)),
                dy: 12,
                child: SizedBox(
                  width: cardWidth,
                  child: JobCard(job: jobs[i]),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Salary (the number a seeker decides on) shown large and bold, with the pay
/// period as a lighter suffix. Scales down instead of clipping in narrow cards.
class _Salary extends StatelessWidget {
  const _Salary({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final salary = job.salaryText;
    if (salary == null || salary.isEmpty) return const SizedBox.shrink();
    final period = salaryPeriodLabel(context, job.salaryPeriod);
    return FittedBox(
      fit: BoxFit.scaleDown,
      alignment: Alignment.centerLeft,
      child: RichText(
        maxLines: 1,
        text: TextSpan(
          text: salary,
          style: context.text.titleLarge?.copyWith(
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
    );
  }
}

/// A dotted, single-run meta line: "Location · Full-time · Experience". Wraps
/// gracefully rather than overflowing.
class _MetaLine extends StatelessWidget {
  const _MetaLine({required this.parts, this.lead});
  final List<String> parts;

  /// Shown first (the distance from home), before the text parts.
  final Widget? lead;

  /// The gap, dot and gap set before every item.
  static const _sep = AppSpacing.sm * 2 + 3;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final style = context.text.bodySmall?.copyWith(color: colors.textSecondary);
    final dot = Container(
      width: 3,
      height: 3,
      margin: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
      decoration: BoxDecoration(
        color: colors.textSecondary.withValues(alpha: 0.6),
        shape: BoxShape.circle,
      ),
    );
    // Every item carries its dot in front; [_DotWrap] slides each row left
    // by one separator under a clip, so the dot of whichever item starts a
    // row is cut off: no row starts (or ends) with a dot.
    return _DotWrap(
      lead: _sep,
      runSpacing: AppSpacing.xs,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        for (final item in [
          ?lead,
          for (final p in parts) Text(p, style: style),
        ])
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              dot,
              Flexible(child: item),
            ],
          ),
      ],
    );
  }
}

/// A [Wrap] whose rows all start [lead] pixels left of its box, clipped:
/// the leading separator of each row's first child is hidden.
class _DotWrap extends Wrap {
  const _DotWrap({
    required this.lead,
    super.runSpacing,
    super.crossAxisAlignment,
    super.children,
  });

  final double lead;

  @override
  RenderWrap createRenderObject(BuildContext context) => _RenderDotWrap(
    lead: lead,
    runSpacing: runSpacing,
    crossAxisAlignment: crossAxisAlignment,
    textDirection: textDirection ?? Directionality.maybeOf(context),
  );

  @override
  void updateRenderObject(BuildContext context, RenderWrap renderObject) {
    super.updateRenderObject(context, renderObject);
    (renderObject as _RenderDotWrap).lead = lead;
  }
}

class _RenderDotWrap extends RenderWrap {
  _RenderDotWrap({
    required this._lead,
    super.runSpacing,
    super.crossAxisAlignment,
    super.textDirection,
  });

  double _lead;
  set lead(double v) {
    if (v == _lead) return;
    _lead = v;
    markNeedsLayout();
  }

  final _clip = LayerHandle<ClipRectLayer>();

  @override
  void performLayout() {
    super.performLayout();
    var child = firstChild;
    while (child != null) {
      final data = child.parentData! as WrapParentData;
      data.offset = data.offset.translate(-_lead, 0);
      child = data.nextSibling;
    }
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    _clip.layer = context.pushClipRect(
      needsCompositing,
      offset,
      Offset.zero & size,
      super.paint,
      oldLayer: _clip.layer,
    );
  }

  @override
  void dispose() {
    _clip.layer = null;
    super.dispose();
  }
}

/// A small, animated toggle icon (bookmark / archive) on a 48×48 tap
/// target. The icon pops with a scale when its state flips.
class _IconToggle extends StatelessWidget {
  const _IconToggle({
    required this.active,
    required this.activeIcon,
    required this.inactiveIcon,
    required this.activeColor,
    required this.semanticLabel,
    required this.onTap,
    this.size = 24,
  });

  final bool active;
  final IconData activeIcon;
  final IconData inactiveIcon;
  final Color activeColor;
  final String semanticLabel;
  final VoidCallback onTap;
  final double size;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Semantics(
      button: true,
      label: semanticLabel,
      child: InkResponse(
        onTap: onTap,
        radius: 24,
        // 48×48 whatever the icon size: the platforms' minimum target, and
        // the two toggles sit edge to edge so their bands don't overlap.
        child: SizedBox.square(
          dimension: 48,
          child: Center(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 250),
              switchInCurve: Curves.easeOutBack,
              transitionBuilder: (child, anim) =>
                  ScaleTransition(scale: anim, child: child),
              child: Icon(
                active ? activeIcon : inactiveIcon,
                key: ValueKey(active),
                size: size,
                color: active ? activeColor : colors.textSecondary,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The company's logo, or its initial on a stable colour when there is none.
/// Shared by [JobCard] and the compact map card.
class JobCompanyLogo extends StatelessWidget {
  const JobCompanyLogo({
    super.key,
    required this.name,
    this.url,
    this.glow = false,
    this.size = 52,
  });
  final String name;
  final String? url;
  final double size;

  /// Brand/Premium listings get a fine ink ring round the logo.
  final bool glow;

  static const _palette = [
    Color(0xFF0A0A0A),
    Color(0xFF1A1A1A),
    Color(0xFF0EA5E9),
    Color(0xFF16A34A),
    Color(0xFFDB2777),
  ];

  @override
  Widget build(BuildContext context) {
    final color = _palette[name.hashCode.abs() % _palette.length];
    final letter = name.isEmpty ? '?' : name.substring(0, 1).toUpperCase();
    final fallback = ColoredBox(
      color: color,
      child: Center(
        child: Text(
          letter,
          style: context.text.titleLarge?.copyWith(
            color: Colors.white,
            fontWeight: FontWeight.w800,
          ),
        ),
      ),
    );
    final logo = ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: SizedBox(
        height: size,
        width: size,
        child: (url == null || url!.isEmpty)
            ? fallback
            : CachedNetworkImage(
                imageUrl: url!,
                fit: BoxFit.cover,
                // A quiet tile while it loads, not an empty gap beside the
                // title on a slow connection.
                placeholder: (_, _) =>
                    ColoredBox(color: context.colors.surfaceVariant),
                errorWidget: (_, _, _) => fallback,
              ),
      ),
    );
    if (!glow) return logo;
    // A paid listing: a fine ink ring round the logo, not a volt glow.
    return Container(
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.md + 2),
        border: Border.all(
          color: context.colors.textPrimary.withValues(alpha: 0.25),
        ),
      ),
      child: logo,
    );
  }
}

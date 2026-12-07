import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../application/home_point_controller.dart';
import '../domain/home_point.dart';
import 'home_point_sheet.dart';

/// A distance written for the reader's language: `3,2 km` (uz), `3,2 км`
/// (ru), `3.2 km` (en); metres under 1 km; whole km from 10 km up, where a
/// decimal is false precision for a straight-line estimate. A no-break space
/// keeps "4,1 km" on one line.
String commuteDistanceText(BuildContext context, double km) {
  final lang = Localizations.localeOf(context).languageCode;
  final ru = lang == 'ru';
  if (km < 1) {
    final m = (km * 1000 / 50).round() * 50;
    return '${m < 50 ? 50 : m}\u00A0${ru ? 'м' : 'm'}';
  }
  final unit = ru ? 'км' : 'km';
  if (km >= 10) return '${km.round()}\u00A0$unit';
  final fixed = km.toStringAsFixed(1);
  return '${lang == 'en' ? fixed : fixed.replaceAll('.', ',')}\u00A0$unit';
}

/// Colour per commute band: volt-green for close, amber for a normal city
/// commute, muted for far — the eye finds the close jobs first.
Color commuteBandColor(BuildContext context, CommuteBand band) {
  final colors = context.colors;
  return switch (band) {
    CommuteBand.near => colors.success,
    CommuteBand.medium => colors.warning,
    CommuteBand.far => colors.textSecondary,
  };
}

/// "3,2 km" pill with a band-coloured dot, measured from the seeker's home.
/// Renders nothing until a home point is set or when the job has no exact
/// address — a city-centre guess would be a made-up distance.
class CommuteBadge extends ConsumerWidget {
  const CommuteBadge({
    super.key,
    required this.lat,
    required this.lng,
    this.plain = false,
  });

  final double? lat;
  final double? lng;

  /// Inline text for a card's meta line: the house, the distance and a small
  /// band dot, no tinted pill.
  final bool plain;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final home = ref.watch(homePointProvider);
    final km = home?.kmTo(lat, lng);
    if (km == null) return const SizedBox.shrink();
    final band = CommuteBand.of(km);
    final color = commuteBandColor(context, band);
    final text = commuteDistanceText(context, km);
    if (plain) {
      return Semantics(
        label: context.l10n.commuteFromHome(text),
        excludeSemantics: true,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.home_rounded,
              size: 14,
              color: context.colors.textPrimary,
            ),
            const SizedBox(width: 3),
            Text(
              text,
              style: context.text.bodySmall?.copyWith(
                color: context.colors.textPrimary,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(width: 4),
            Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            ),
          ],
        ),
      );
    }
    return Semantics(
      label: context.l10n.commuteFromHome(text),
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(AppRadius.pill),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.home_rounded, size: 12, color: color),
            const SizedBox(width: 4),
            Text(
              text,
              style: context.text.labelSmall?.copyWith(
                color: context.colors.textPrimary,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// "Uyim" / "Uyni belgilang" pill that opens the home-point sheet. Sits on
/// the map and in search, where distance is the question being asked.
class HomePointChip extends ConsumerWidget {
  const HomePointChip({super.key, this.elevated = false});

  /// Floating over a map: a shadow so it reads above the tiles.
  final bool elevated;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final set = ref.watch(homePointProvider) != null;
    return Material(
      color: set ? colors.textPrimary : colors.surface,
      shape: StadiumBorder(
        side: set ? BorderSide.none : BorderSide(color: colors.border),
      ),
      elevation: elevated ? 2 : 0,
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: () => showHomePointSheet(context),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  set ? Icons.home_rounded : Icons.add_home_outlined,
                  size: 18,
                  color: set ? colors.surface : colors.textPrimary,
                ),
                const SizedBox(width: AppSpacing.xs),
                Flexible(
                  child: Text(
                    set ? l.homePointChipSet : l.homePointChipUnset,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.text.labelLarge?.copyWith(
                      color: set ? colors.surface : colors.textPrimary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

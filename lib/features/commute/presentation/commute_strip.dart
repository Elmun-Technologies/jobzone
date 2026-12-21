import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../application/home_point_controller.dart';
import '../domain/home_point.dart';
import 'commute_badge.dart';

/// Round directly at the external boundary. The saved profile's 0.005°
/// grid is still more precise than the 0.01° area shared with Yandex.
Uri yandexRouteUri(HomePoint from, double toLat, double toLng) {
  String area(double value) => ((value * 100).round() / 100).toStringAsFixed(2);
  return Uri.https('yandex.uz', '/maps/', {
    'rtext': '${area(from.lat)},${area(from.lng)}~$toLat,$toLng',
    'rtt': 'mt',
  });
}

/// The job-details answer to "how do I get there": distance from home with
/// its band, and a route button. Before a home point exists it offers to set
/// one; for a job with no exact address it renders nothing.
class CommuteStrip extends ConsumerWidget {
  const CommuteStrip({super.key, required this.lat, required this.lng});

  final double? lat;
  final double? lng;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (lat == null || lng == null) return const SizedBox.shrink();
    final l = context.l10n;
    final colors = context.colors;
    final home = ref.watch(homePointProvider);
    if (home == null) return const HomePointChip();

    final km = home.kmTo(lat, lng)!;
    final band = CommuteBand.of(km);
    final bandLabel = switch (band) {
      CommuteBand.near => l.commuteBandNear,
      CommuteBand.medium => l.commuteBandMedium,
      CommuteBand.far => l.commuteBandFar,
    };
    final color = commuteBandColor(context, band);
    final route = TextButton.icon(
      style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
      onPressed: () async {
        try {
          final ok = await launchUrl(
            yandexRouteUri(home, lat!, lng!),
            mode: LaunchMode.externalApplication,
          );
          if (ok) return;
        } catch (_) {
          // The external map app or browser may not be available.
        }
        if (context.mounted) showErrorSnack(context, l.errUnknown);
      },
      icon: const Icon(Icons.directions_bus_rounded, size: 18),
      label: Text(l.commuteRouteCta),
    );
    final facts = Row(
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: AppSpacing.sm),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                l.commuteFromHome(commuteDistanceText(context, km)),
                style: context.text.titleSmall?.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
              Text(
                '$bandLabel · ${l.commuteStraightLine}',
                style: context.text.bodySmall?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ],
    );
    return Container(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.sm,
        AppSpacing.md,
        AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: colors.cardBorder),
      ),
      // A tooltip alone is easy to miss on touchscreens.
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          facts,
          const SizedBox(height: AppSpacing.sm),
          Text(
            l.commuteRouteHint,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          route,
        ],
      ),
    );
  }
}

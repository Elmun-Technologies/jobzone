import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../application/home_point_controller.dart';
import '../domain/home_point.dart';
import 'commute_badge.dart';

/// Yandex Maps route from [from] to the job, by public transport (`rtt=mt`).
/// Opens the Yandex Maps / Go app when installed, the website otherwise — and
/// Yandex, not us, then states the real travel time.
Uri yandexRouteUri(HomePoint from, double toLat, double toLng) => Uri.parse(
  'https://yandex.uz/maps/?rtext=${from.lat},${from.lng}~$toLat,$toLng'
  '&rtt=mt',
);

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
    final route = Tooltip(
      message: l.commuteRouteHint,
      child: TextButton.icon(
        style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
        onPressed: () async {
          final ok = await launchUrl(
            yandexRouteUri(home, lat!, lng!),
            mode: LaunchMode.externalApplication,
          );
          if (!ok && context.mounted) showErrorSnack(context, l.errUnknown);
        },
        icon: const Icon(Icons.directions_bus_rounded, size: 18),
        label: Text(l.commuteRouteCta),
      ),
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
        AppSpacing.xs,
        AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: colors.cardBorder),
      ),
      // Side by side when there is room; on a small phone or with large
      // text the route button drops under the distance instead of
      // squeezing it.
      child: LayoutBuilder(
        builder: (context, box) {
          final roomy =
              box.maxWidth / MediaQuery.textScalerOf(context).scale(1) >= 300;
          return roomy
              ? Row(
                  children: [
                    Expanded(child: facts),
                    route,
                  ],
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [facts, route],
                );
        },
      ),
    );
  }
}

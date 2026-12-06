import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/jz_map/jz_location_picker.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../permissions/data/permission_service.dart';
import '../application/home_point_controller.dart';
import '../domain/home_point.dart';

/// Asks where the seeker lives: "I'm at home now" (GPS) or a tap on the map.
/// Resolves to true once a point is saved.
Future<bool?> showHomePointSheet(BuildContext context) {
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: context.colors.surface,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (_) => const _HomePointSheet(),
  );
}

class _HomePointSheet extends ConsumerStatefulWidget {
  const _HomePointSheet();

  @override
  ConsumerState<_HomePointSheet> createState() => _HomePointSheetState();
}

class _HomePointSheetState extends ConsumerState<_HomePointSheet> {
  bool _locating = false;

  Future<void> _save(HomePoint point) async {
    final l = context.l10n;
    final synced = await ref.read(homePointProvider.notifier).set(point);
    if (!mounted) return;
    Navigator.of(context).pop(true);
    if (synced) {
      showSuccessSnack(context, l.homePointSaved);
    } else {
      showInfoSnack(context, l.homePointSavedLocalOnly);
    }
  }

  Future<void> _useGps() async {
    setState(() => _locating = true);
    final pos = await ref.read(permissionServiceProvider).currentPosition();
    if (!mounted) return;
    setState(() => _locating = false);
    if (pos == null) {
      showInfoSnack(context, context.l10n.locationUnavailable);
      return;
    }
    await _save(HomePoint(pos.latitude, pos.longitude));
  }

  Future<void> _pickOnMap() async {
    final l = context.l10n;
    final current = ref.read(homePointProvider);
    final picked = await Navigator.of(context).push<LatLng>(
      MaterialPageRoute(
        builder: (_) => JzLocationPicker(
          title: l.homePointPickTitle,
          hint: l.homePointPickHint,
          initial: current == null ? null : LatLng(current.lat, current.lng),
        ),
      ),
    );
    if (picked == null || !mounted) return;
    await _save(HomePoint(picked.latitude, picked.longitude));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final hasHome = ref.watch(homePointProvider) != null;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          AppSpacing.lg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                margin: const EdgeInsets.only(bottom: AppSpacing.lg),
                decoration: BoxDecoration(
                  color: colors.border,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            Container(
              width: 48,
              height: 48,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: colors.textPrimary,
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Icon(Icons.home_rounded, color: colors.surface),
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              l.homePointTitle,
              style: context.text.titleLarge?.copyWith(
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(l.homePointBody, style: context.text.bodyMedium),
            const SizedBox(height: AppSpacing.lg),
            JzPrimaryButton(
              label: l.homePointUseGps,
              icon: Icons.my_location_rounded,
              loading: _locating,
              onPressed: _useGps,
            ),
            const SizedBox(height: AppSpacing.md),
            OutlinedButton.icon(
              onPressed: _locating ? null : _pickOnMap,
              icon: const Icon(Icons.map_outlined),
              label: Text(l.homePointPickOnMap),
            ),
            const SizedBox(height: AppSpacing.lg),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  Icons.lock_outline_rounded,
                  size: 16,
                  color: colors.textSecondary,
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    l.homePointPrivacy,
                    style: context.text.bodySmall?.copyWith(
                      color: colors.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
            if (hasHome) ...[
              const SizedBox(height: AppSpacing.sm),
              Center(
                child: TextButton(
                  onPressed: () async {
                    await ref.read(homePointProvider.notifier).clear();
                    if (context.mounted) Navigator.of(context).pop(false);
                  },
                  child: Text(
                    l.homePointRemove,
                    style: TextStyle(color: colors.danger),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

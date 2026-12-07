import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import 'jz_map.dart';

/// Full-screen map picker: tap the map to drop the pin; the chosen [LatLng] is
/// returned via `Navigator.pop`. Used for a job's work address and for the
/// seeker's home point. Renders Yandex (official SDK) on mobile and
/// OpenStreetMap on web (via [JzMapView]).
class JzLocationPicker extends StatefulWidget {
  const JzLocationPicker({super.key, this.initial, this.title, this.hint});

  final LatLng? initial;

  /// Top-bar title; defaults to the work-address label.
  final String? title;

  /// Optional one-line explanation under the title.
  final String? hint;

  @override
  State<JzLocationPicker> createState() => _JzLocationPickerState();
}

class _JzLocationPickerState extends State<JzLocationPicker> {
  static const _tashkent = LatLng(41.3111, 69.2797);
  late LatLng? _picked = widget.initial;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final center = _picked ?? widget.initial ?? _tashkent;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: widget.title ?? l.fieldWorkAddress),
            ),
            if (widget.hint != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.md,
                ),
                child: Text(
                  widget.hint!,
                  style: context.text.bodySmall?.copyWith(
                    color: context.colors.textSecondary,
                  ),
                ),
              ),
            Expanded(
              child: JzMapView(
                initialCenter: center,
                initialZoom: 13,
                onMapTap: (point) => setState(() => _picked = point),
                markers: _picked == null
                    ? const []
                    : [
                        JzMapMarker(
                          id: 'picked',
                          point: _picked!,
                          kind: JzMarkerKind.picked,
                        ),
                      ],
              ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: JzPrimaryButton(
                  label: l.useThisLocation,
                  onPressed: () => Navigator.of(context).pop(_picked ?? center),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

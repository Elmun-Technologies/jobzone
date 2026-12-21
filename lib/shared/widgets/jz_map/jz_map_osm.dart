import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import 'cluster_grid.dart';
import 'jz_map_types.dart';
import 'marker_bitmaps.dart' show JzPinStyle;

/// No-op init matching the mobile implementation's `initJzMap()` (which does
/// the real Yandex SDK init); the OSM map needs no setup or API key.
Future<void> initJzMap() async {}

/// OpenStreetMap (flutter_map) implementation — the web map (where the native
/// Yandex SDK has no support). Keyless. Supports grid clustering, job-title
/// salary-pill markers and a "me" dot, matching the Yandex implementation.
class JzMapView extends StatefulWidget {
  const JzMapView({
    super.key,
    required this.initialCenter,
    this.initialZoom = 12,
    this.markers = const [],
    this.onMapTap,
    this.controller,
    this.cluster = false,
    this.myLocation,
  });

  final LatLng initialCenter;
  final double initialZoom;
  final List<JzMapMarker> markers;
  final void Function(LatLng point)? onMapTap;
  final JzMapController? controller;

  /// When true, nearby markers collapse into count bubbles that split on zoom.
  final bool cluster;

  /// The user's current location, shown as a blue dot when set.
  final LatLng? myLocation;

  @override
  State<JzMapView> createState() => _JzMapViewState();
}

class _JzMapViewState extends State<JzMapView> {
  final _map = MapController();

  @override
  void initState() {
    super.initState();
    widget.controller?.bind((p, zoom) => _map.move(p, zoom));
    widget.controller?.readBounds = () {
      final b = _map.camera.visibleBounds;
      return boundsOfCorners([b.southWest, b.northEast]);
    };
  }

  @override
  void dispose() {
    widget.controller?.unbind();
    _map.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FlutterMap(
      mapController: _map,
      options: MapOptions(
        initialCenter: widget.initialCenter,
        initialZoom: widget.initialZoom,
        minZoom: 3,
        backgroundColor: Theme.of(context).brightness == Brightness.dark
            ? const Color(0xFF1C1C1F)
            : const Color(0xFFE8E8E4),
        maxZoom: 18,
        interactionOptions: const InteractionOptions(
          flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
        ),
        onTap: widget.onMapTap == null
            ? null
            : (_, point) => widget.onMapTap!(point),
      ),
      children: [
        TileLayer(
          urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
          userAgentPackageName: 'io.jobzone.jobzone',
          // Night tiles in the dark theme (the same OSM tiles, inverted and
          // re-tinted), matching the Yandex map's night mode on device.
          tileBuilder: Theme.of(context).brightness == Brightness.dark
              ? darkModeTileBuilder
              : null,
        ),
        if (widget.cluster)
          _ClusterLayer(markers: widget.markers, controller: _map)
        else
          MarkerLayer(markers: [for (final m in widget.markers) _markerFor(m)]),
        if (widget.myLocation != null)
          MarkerLayer(
            markers: [
              Marker(
                point: widget.myLocation!,
                width: 26,
                height: 26,
                child: const _MeDot(),
              ),
            ],
          ),
      ],
    );
  }
}

/// A single (non-clustered) job/applicant marker.
Marker _markerFor(JzMapMarker m) {
  if (m.kind == JzMarkerKind.home) {
    return Marker(
      point: m.point,
      width: 36,
      height: 36,
      child: const _HomeBadge(),
    );
  }
  final job = m.kind == JzMarkerKind.job;
  final hasLogo = job && (m.imageUrl?.isNotEmpty ?? false);
  final rich = job && (hasLogo || m.label != null);
  return Marker(
    point: m.point,
    // Wide enough for a truncated job title.
    width: rich ? 168 : 44,
    height: hasLogo ? 78 : (rich ? 40 : 44),
    alignment: rich ? Alignment.center : Alignment.topCenter,
    child: _MarkerChild(marker: m),
  );
}

/// Reprojects markers to the screen on every camera change (via
/// [MapCamera.of]) and groups nearby ones into count bubbles.
class _ClusterLayer extends StatelessWidget {
  const _ClusterLayer({required this.markers, required this.controller});

  final List<JzMapMarker> markers;
  final MapController controller;

  @override
  Widget build(BuildContext context) {
    final camera = MapCamera.of(context);
    // Home never folds into a count; it is drawn on its own.
    final projected = <(JzMapMarker, Offset)>[
      for (final m in markers)
        if (m.kind != JzMarkerKind.home)
          (m, camera.latLngToScreenOffset(m.point)),
    ];
    final groups = clusterByGrid(projected, 64);

    final out = <Marker>[];
    for (final g in groups) {
      if (g.length == 1) {
        out.add(_markerFor(g.first));
      } else {
        var lat = 0.0, lng = 0.0;
        for (final m in g) {
          lat += m.point.latitude;
          lng += m.point.longitude;
        }
        final center = LatLng(lat / g.length, lng / g.length);
        // Jobs at one address never come apart by zooming: there a tap
        // opens the leader (its card), elsewhere it zooms in.
        final samePlace =
            g.every((m) => m.point == g.first.point) || camera.zoom >= 17;
        void zoomIn() => controller.move(center, camera.zoom + 2);
        // The fold speaks with its best-paid pin's pill and "+N" (as on the
        // web and the Yandex map); unlabelled pins keep a count disc.
        final lead = foldLeader(g);
        out.add(
          lead.label == null
              ? Marker(
                  point: center,
                  width: 46,
                  height: 46,
                  child: _ClusterBubble(count: g.length, onTap: zoomIn),
                )
              : Marker(
                  point: center,
                  width: 168,
                  height: 40,
                  child: GestureDetector(
                    onTap: samePlace ? (lead.onTap ?? zoomIn) : zoomIn,
                    child: Center(
                      child: _LabelTag(
                        label: lead.label!,
                        selected: lead.selected,
                        tier: lead.tier,
                        more: g.length - 1,
                      ),
                    ),
                  ),
                ),
        );
      }
    }
    for (final m in markers) {
      if (m.kind == JzMarkerKind.home) out.add(_markerFor(m));
    }
    // The selected pin is drawn last, so it sits above its neighbours.
    final selected = out.indexWhere((mk) {
      final c = mk.child;
      return c is _MarkerChild && c.marker.selected;
    });
    if (selected >= 0) out.add(out.removeAt(selected));
    return MarkerLayer(markers: out);
  }
}

class _MarkerChild extends StatelessWidget {
  const _MarkerChild({required this.marker});
  final JzMapMarker marker;

  @override
  Widget build(BuildContext context) {
    final isJob = marker.kind == JzMarkerKind.job;
    final hasLogo = marker.imageUrl?.isNotEmpty ?? false;
    if (isJob && (marker.label != null || hasLogo)) {
      final content = Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (hasLogo)
            _LogoAvatar(
              url: marker.imageUrl!,
              tier: marker.tier,
              selected: marker.selected,
            ),
          if (hasLogo && marker.label != null) const SizedBox(height: 3),
          if (marker.label != null)
            _LabelTag(
              label: marker.label!,
              selected: marker.selected,
              tier: marker.tier,
            ),
        ],
      );
      return marker.onTap == null
          ? content
          : GestureDetector(onTap: marker.onTap, child: content);
    }
    return _Pin(kind: marker.kind, onTap: marker.onTap);
  }
}

/// The salary pill — white with ink figures, ink when selected, premium an
/// ink pill with a volt dot ([JzPinStyle], the same look as the Yandex
/// bitmaps and the web).
class _LabelTag extends StatelessWidget {
  const _LabelTag({
    required this.label,
    this.selected = false,
    this.tier = JzMarkerTier.none,
    this.more = 0,
  });
  final String label;
  final bool selected;
  final JzMarkerTier tier;

  /// Pins folded under this one, shown as "+N".
  final int more;

  @override
  Widget build(BuildContext context) {
    final s = JzPinStyle.of(selected: selected, tier: tier);
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      height: JzPinStyle.height,
      padding: const EdgeInsets.symmetric(horizontal: JzPinStyle.padH),
      decoration: BoxDecoration(
        color: s.background,
        borderRadius: BorderRadius.circular(JzPinStyle.height / 2),
        border: Border.all(color: s.border, width: s.borderWidth),
        boxShadow: [
          if (s.ring != null) BoxShadow(color: s.ring!, spreadRadius: 2.5),
          const BoxShadow(
            color: Color(0x2E0A0A0A),
            blurRadius: 10,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (s.dot) ...[
            Container(
              width: JzPinStyle.dotSize,
              height: JzPinStyle.dotSize,
              decoration: const BoxDecoration(
                color: JzPinStyle.volt,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: s.foreground,
                fontWeight: FontWeight.w700,
                fontSize: JzPinStyle.fontSize,
                height: 1.1,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
          if (more > 0) ...[
            const SizedBox(width: 6),
            Container(
              height: 18,
              padding: const EdgeInsets.symmetric(horizontal: 5),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: s.moreBackground,
                borderRadius: BorderRadius.circular(9),
              ),
              child: Text(
                '+$more',
                style: TextStyle(
                  color: s.foreground,
                  fontWeight: FontWeight.w800,
                  fontSize: 11,
                  height: 1,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// The seeker's home point: an ink disc with a white house.
class _HomeBadge extends StatelessWidget {
  const _HomeBadge();

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: JzPinStyle.ink,
        shape: BoxShape.circle,
        border: Border.all(color: Colors.white, width: 2.5),
        boxShadow: const [
          BoxShadow(
            color: Color(0x2E0A0A0A),
            blurRadius: 10,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: const Icon(Icons.home_rounded, color: Colors.white, size: 18),
    );
  }
}

class _LogoAvatar extends StatelessWidget {
  const _LogoAvatar({
    required this.url,
    this.tier = JzMarkerTier.none,
    this.selected = false,
  });
  final String url;
  final JzMarkerTier tier;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    const fallback = ColoredBox(
      color: JzPinStyle.ink,
      child: Icon(Icons.business_rounded, color: Colors.white, size: 20),
    );
    final strong = selected || tier == JzMarkerTier.premium;
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.white,
        border: Border.all(
          color: strong ? JzPinStyle.ink : Colors.white,
          width: 2.5,
        ),
        boxShadow: const [
          BoxShadow(
            color: Color(0x2E0A0A0A),
            blurRadius: 10,
            offset: Offset(0, 2),
          ),
        ],
      ),
      child: ClipOval(
        child: CachedNetworkImage(
          imageUrl: url,
          fit: BoxFit.cover,
          errorWidget: (_, _, _) => fallback,
          placeholder: (_, _) => const ColoredBox(color: Color(0xFFE5E7EB)),
        ),
      ),
    );
  }
}

class _ClusterBubble extends StatelessWidget {
  const _ClusterBubble({required this.count, required this.onTap});
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        alignment: Alignment.center,
        decoration: BoxDecoration(
          // A quiet white disc with an ink count, like the pills.
          color: Colors.white,
          shape: BoxShape.circle,
          border: Border.all(color: JzPinStyle.hairline),
          boxShadow: const [
            BoxShadow(
              color: Color(0x2E0A0A0A),
              blurRadius: 10,
              offset: Offset(0, 2),
            ),
          ],
        ),
        child: Text(
          '$count',
          style: const TextStyle(
            color: JzPinStyle.ink,
            fontWeight: FontWeight.w800,
            fontSize: 14,
            fontFeatures: [FontFeature.tabularFigures()],
          ),
        ),
      ),
    );
  }
}

class _MeDot extends StatelessWidget {
  const _MeDot();

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF0D80F2),
        shape: BoxShape.circle,
        border: Border.all(color: Colors.white, width: 3),
        boxShadow: const [
          BoxShadow(color: Colors.black26, blurRadius: 4, offset: Offset(0, 2)),
        ],
      ),
    );
  }
}

class _Pin extends StatelessWidget {
  const _Pin({required this.kind, this.onTap});
  final JzMarkerKind kind;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final isApplicant = kind == JzMarkerKind.applicant;
    final icon = isApplicant
        ? Icons.person_pin_circle_rounded
        : Icons.location_on_rounded;
    final color = isApplicant
        ? const Color(0xFF0D80F2)
        : const Color(0xFF0A0A0A);
    final pin = Icon(
      icon,
      color: color,
      size: 40,
      shadows: const [
        Shadow(color: Colors.black26, blurRadius: 4, offset: Offset(0, 2)),
      ],
    );
    return onTap == null ? pin : GestureDetector(onTap: onTap, child: pin);
  }
}

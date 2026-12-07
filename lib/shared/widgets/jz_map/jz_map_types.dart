import 'package:flutter/widgets.dart';
import 'package:latlong2/latlong.dart';

/// Marker kind → pin colour/icon. Keeps call-sites free of platform details.
///
/// `home` is the seeker's own home point: an ink disc with a white house,
/// the same mark as on the web map.
enum JzMarkerKind { job, applicant, picked, home }

/// Listing-tier visual for a job marker: `premium` is an ink pill with a
/// volt dot, `brand` a white pill with an ink outline; `none` is plain.
enum JzMarkerTier { none, brand, premium }

/// A pin on a [JzMapView]. Uses the app-wide `latlong2` [LatLng]; the platform
/// implementations convert to their native point type.
class JzMapMarker {
  const JzMapMarker({
    required this.id,
    required this.point,
    this.kind = JzMarkerKind.job,
    this.tier = JzMarkerTier.none,
    this.label,
    this.imageUrl,
    this.onTap,
    this.selected = false,
    this.weight = 0,
  });

  /// Stable id, unique within one map's marker set.
  final String id;
  final LatLng point;
  final JzMarkerKind kind;

  /// Paid listing tier — see [JzMarkerTier].
  final JzMarkerTier tier;

  /// Optional short text shown on the marker (e.g. the job title). Mobile renders it
  /// into the pin bitmap as a pill; web shows it as a pill widget. Null → a
  /// plain pin.
  final String? label;

  /// Optional logo (e.g. a company logo) shown as a circular avatar above the
  /// label. Mobile composites it into the bitmap; web uses a network image.
  final String? imageUrl;
  final VoidCallback? onTap;

  /// The pin of the card the seeker is looking at: drawn in ink (the rest
  /// stay white) and on top of its neighbours.
  final bool selected;

  /// Which pin leads when nearby pins fold together (the job's pay): the
  /// fold shows the leader's pill with "+N" for the rest.
  final num weight;
}

/// Imperative handle to recenter the map (e.g. a "my location" button). Bound by
/// whichever [JzMapView] implementation is active; calls before binding no-op.
class JzMapController {
  void Function(LatLng point, double zoom)? _move;

  void moveTo(LatLng point, {double zoom = 13}) => _move?.call(point, zoom);

  // ignore: use_setters_to_change_properties
  void bind(void Function(LatLng, double) move) => _move = move;
  void unbind() => _move = null;
}

/// The pin that speaks for a fold of nearby pins: the selected one if it is
/// there, else the highest [JzMapMarker.weight] (ties: the first).
JzMapMarker foldLeader(Iterable<JzMapMarker> pins) {
  JzMapMarker? best;
  for (final m in pins) {
    if (m.selected) return m;
    if (best == null || m.weight > best.weight) best = m;
  }
  return best!;
}

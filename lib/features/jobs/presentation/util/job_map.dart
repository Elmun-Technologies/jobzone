import 'package:latlong2/latlong.dart';

import '../../../../shared/utils/uz_geo.dart';
import '../../../geo/domain/local_area.dart';
import '../../domain/job.dart';

/// The map can open on a manually chosen region even without a device fix.
/// For regions named after something other than their capital, use the
/// capital's known centroid when no district centroid is available.
String? _capital(String? region) => switch (region) {
  "Qoraqalpog'iston" => 'Nukus',
  'Qashqadaryo' => 'Qarshi',
  'Surxondaryo' => 'Termiz',
  'Sirdaryo' => 'Guliston',
  'Xorazm' => 'Urganch',
  _ => region,
};

LatLng? areaMapCenter(LocalArea? area) {
  if (area == null) return null;
  if (area.lat != null && area.lng != null) {
    return LatLng(area.lat!, area.lng!);
  }
  return cityLatLng(area.district) ?? cityLatLng(_capital(area.region));
}

/// Use the employer's pin when available and keep the same deterministic
/// city jitter on the preview, full map and carousel.
LatLng jobMapPoint(Job job) {
  if (job.lat != null && job.lng != null) return LatLng(job.lat!, job.lng!);
  final place = [
    job.district,
    job.city,
    _capital(job.region),
  ].firstWhere((name) => cityLatLng(name) != null, orElse: () => null);
  return jobLatLng(city: place, id: job.id);
}

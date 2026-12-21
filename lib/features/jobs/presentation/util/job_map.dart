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

/// Prefer the server map projection. Never invent a coordinate for an
/// unknown town or treat the default camera as a vacancy location.
LatLng? jobMapPoint(Job job) {
  final exact = jobLatLng(lat: job.lat, lng: job.lng, id: job.id);
  if (exact != null) return exact;
  return jobLatLng(
    lat: job.mapLat,
    lng: job.mapLng,
    id: job.id,
    city: cityLatLng(job.district) != null ? job.district : job.city,
  );
}

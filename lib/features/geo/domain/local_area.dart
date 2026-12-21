import 'dart:convert';

import 'package:flutter/services.dart';

import '../../../core/utils/geo.dart';
import '../../../core/utils/search_term.dart';
import '../../../core/utils/uzbekistan_regions.dart';
import '../../jobs/domain/job.dart';
import 'place_aliases.dart';

/// A local ranking preference. The optional point is snapped to ~1 km.
class LocalArea {
  const LocalArea({required this.region, this.district, this.lat, this.lng});

  final String region;
  final String? district;
  final double? lat;
  final double? lng;

  Map<String, dynamic> toJson() => {
    'region': region,
    'district': district,
    'lat': _rounded(lat),
    'lng': _rounded(lng),
  };

  static LocalArea? fromJson(Object? json) {
    if (json is! Map) return null;
    final region = json['region'];
    final district = json['district'];
    final lat = json['lat'];
    final lng = json['lng'];
    if (region is! String || !uzbekistanRegions.containsKey(region)) {
      return null;
    }
    if (district != null &&
        (district is! String || !districtsFor(region).contains(district))) {
      return null;
    }
    if (lat == null && lng == null) {
      return LocalArea(region: region, district: district as String?);
    }
    if (lat is! num || lng is! num || !_valid(lat, lng)) return null;
    return LocalArea(
      region: region,
      district: district as String?,
      lat: _rounded(lat),
      lng: _rounded(lng),
    );
  }

  @override
  bool operator ==(Object other) =>
      other is LocalArea &&
      other.region == region &&
      other.district == district &&
      other.lat == lat &&
      other.lng == lng;
  @override
  int get hashCode => Object.hash(region, district, lat, lng);
}

bool _valid(num lat, num lng) =>
    lat >= 37 && lat <= 46 && lng >= 55.9 && lng <= 73.3;
double? _rounded(num? n) => n == null ? null : (n * 100).round() / 100;

// Always read the same asset, including in offline mode. The raw coordinates
// never leave the device and aren't used as a cache key.
Future<List<dynamic>>? _cached;
Future<List<dynamic>> _load() async {
  final json = await rootBundle.loadString('webapp/public/geo/uz-v1.json');
  return (jsonDecode(json) as Map)['polygons'] as List<dynamic>;
}

bool _inside(List<dynamic> ring, double x, double y) {
  var hit = false;
  var j = ring.length - 2;
  for (var i = 0; i < ring.length; i += 2) {
    final yi = ring[i + 1] as num;
    final yj = ring[j + 1] as num;
    final xi = ring[i] as num;
    final xj = ring[j] as num;
    if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) {
      hit = !hit;
    }
    j = i;
  }
  return hit;
}

/// HDX COD-AB Uzbekistan ADM2, v01. A polygon can contain holes and a
/// district can consist of more than one disjoint polygon.
Future<LocalArea?> locateArea(double lat, double lng) async {
  if (!_valid(lat, lng)) return null;
  final x = lng * 10000;
  final y = lat * 10000;
  final List<dynamic> polygons;
  try {
    polygons = await (_cached ??= _load());
  } catch (_) {
    _cached = null;
    return null;
  }
  for (final p in polygons) {
    final box = p[2] as List<dynamic>;
    if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue;
    final rings = p[3] as List<dynamic>;
    if (_inside(rings.first as List<dynamic>, x, y) &&
        !rings.skip(1).any((ring) => _inside(ring as List<dynamic>, x, y))) {
      return LocalArea(
        region: p[0] as String,
        district: p[1] as String,
        lat: _rounded(lat),
        lng: _rounded(lng),
      );
    }
  }
  return null;
}

String _key(String? raw) {
  final folded = foldJobSearch(raw ?? '')
      .trim()
      .replaceFirst(RegExp(r'^(?:g\.?\s+|gorod\s+)'), '')
      .replaceFirst(
        RegExp(r'\s+(?:tumani|tuman|rayon|city|oblast|respublikasi)$'),
        '',
      )
      .replaceAll(RegExp('[^a-z0-9]'), '');
  return placeAliases[folded] ?? folded;
}

final _areas = _buildNames();
Map<String, String?> _buildNames() {
  final names = <String, String?>{
    'keles': 'Toshkent viloyati',
    'toshkent': 'Toshkent shahri',
    'tashkent': 'Toshkent shahri',
    'tashkentcity': 'Toshkent shahri',
    'toshkentsh': 'Toshkent shahri',
    'tashkentskaya': 'Toshkent viloyati',
    'tashkentregion': 'Toshkent viloyati',
    'bukhara': 'Buxoro',
    'buxara': 'Buxoro',
    'buxarskaya': 'Buxoro',
    'samarkand': 'Samarqand',
    'samarkandskaya': 'Samarqand',
    'andijan': 'Andijon',
    'andijanregion': 'Andijon',
    'ferghana': "Farg'ona",
    'fergana': "Farg'ona",
    'navoi': 'Navoiy',
    'nukus': "Qoraqalpog'iston",
    'karakalpakstan': "Qoraqalpog'iston",
    'karakalpakistan': "Qoraqalpog'iston",
    'kashkadarya': 'Qashqadaryo',
    'surkhandarya': 'Surxondaryo',
    'khorezm': 'Xorazm',
    'djizak': 'Jizzax',
    'djizax': 'Jizzax',
    'jizzakh': 'Jizzax',
    'syrdarya': 'Sirdaryo',
    'karshi': 'Qashqadaryo',
    'urgench': 'Xorazm',
    'termez': 'Surxondaryo',
    'gulistan': 'Sirdaryo',
  };
  final districts = <String, String?>{};
  for (final region in uzbekistanRegions.keys) {
    final r = _key(region);
    names[r] = region;
    if (!region.startsWith('Toshkent ')) {
      names['${r}viloyati'] = region;
      names['${r}shahri'] = region;
    }
    for (final d in districtsFor(region)) {
      final k = _key(d);
      if (k != 'ozbekiston') {
        districts[k] = districts.containsKey(k) ? null : region;
      }
    }
  }
  return {...districts, ...names};
}

LocalArea? areaFromName(String? name) {
  final key = _key(name);
  final r = _areas[key];
  if (r == null) return null;
  final district = districtsFor(r).where((d) => _key(d) == key).firstOrNull;
  return LocalArea(region: r, district: district);
}

/// Keep identical bands on the server and both clients.
int localityTier(Job job, LocalArea area) {
  final km = geoDistanceKm(area.lat, area.lng, job.lat, job.lng);
  if (km != null && km <= 5) return 0;
  final region =
      _areas[_key(job.region)] ??
      _areas[_key(job.district)] ??
      _areas[_key(job.city)];
  final same = region == area.region;
  final hasDistrict = job.district?.trim().isNotEmpty ?? false;
  final district = _key(hasDistrict ? job.district : job.city);
  if (same &&
      area.district != null &&
      district.isNotEmpty &&
      district == _key(area.district)) {
    return 1;
  }
  if (km != null && km <= 20) return 2;
  return same ? 3 : 4;
}

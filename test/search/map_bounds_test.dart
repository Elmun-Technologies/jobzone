import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/shared/widgets/jz_map/jz_map_types.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/util/job_map.dart';
import 'package:latlong2/latlong.dart';

void main() {
  test('all corners contribute to the requested area', () {
    expect(
      boundsOfCorners(const [
        LatLng(39.2222, 64.34),
        LatLng(40.1111, 64.33),
        LatLng(39.9, 65.02),
        LatLng(39.5, 63.89),
      ]),
      (south: 39.222, west: 63.89, north: 40.112, east: 65.02),
    );
    expect(boundsOfCorners(const [LatLng(39, 64), LatLng(39, 64)]), isNull);
  });
  test('no invented Tashkent pin and no fake distance to a city centre', () {
    const j = Job(
      id: 'unknown',
      title: 'Operator',
      companyId: 'co',
      companyName: 'Shop',
      city: 'Atlantis',
    );
    expect(jobMapPoint(j), isNull);
    expect(jobMapPoint(j.copyWith(lat: 0, lng: 0)), isNull);
    final mapped = Job.fromMap({'id': 'a', 'map_lat': 39.78, 'map_lng': 64.43});
    expect(jobMapPoint(mapped)?.latitude, 39.78);
    expect(mapped.lat, isNull);
  });
}

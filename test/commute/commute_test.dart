import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/commute/domain/home_point.dart';
import 'package:jobzone/features/commute/presentation/commute_strip.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/search/domain/commute_filter.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';

Job _job(String id, {double? lat, double? lng}) => Job(
  id: id,
  title: id,
  companyId: 'c',
  companyName: 'C',
  lat: lat,
  lng: lng,
);

void main() {
  const home = HomePoint(41.3111, 69.2797); // Tashkent centre

  group('HomePoint', () {
    test('coarse snaps to the 0.005° grid', () {
      final c = const HomePoint(41.31234, 69.27891).coarse;
      expect(c.lat, 41.31);
      expect(c.lng, 69.28);
    });

    test('Yandex gets only a 0.01° origin and the full job destination', () {
      const exact = HomePoint(41.31497, 69.27613);
      final uri = yandexRouteUri(exact, 41.31567, 69.28531);
      expect(uri.origin, 'https://yandex.uz');
      expect(uri.queryParameters, {
        'rtext': '41.31,69.28~41.31567,69.28531',
        'rtt': 'mt',
      });
      expect(uri.toString(), isNot(contains('41.31497')));
      expect(uri.toString(), isNot(contains('69.27613')));
      expect(
        yandexRouteUri(
          const HomePoint(-41.316, -69.274),
          1,
          2,
        ).queryParameters['rtext'],
        startsWith('-41.32,-69.27~'),
      );
    });

    test('encode / tryParse round-trip and reject garbage', () {
      expect(HomePoint.tryParse(home.encode()), home);
      expect(HomePoint.tryParse('x,y'), isNull);
      expect(HomePoint.tryParse('91,10'), isNull);
      expect(HomePoint.tryParse(null), isNull);
    });

    test('commute bands', () {
      expect(CommuteBand.of(2.9), CommuteBand.near);
      expect(CommuteBand.of(3), CommuteBand.near);
      expect(CommuteBand.of(7.5), CommuteBand.medium);
      expect(CommuteBand.of(12), CommuteBand.far);
    });
  });

  group('GeoBox', () {
    test('contains the radius in every direction', () {
      final box = GeoBox.around(home, 10);
      // ~10 km north/east of home must be inside the box.
      expect(home.lat + 0.089, lessThanOrEqualTo(box.maxLat));
      expect(home.lng + 0.119, lessThanOrEqualTo(box.maxLng));
      expect(home.lat - 0.089, greaterThanOrEqualTo(box.minLat));
    });

    test('only built when distance matters and a home exists', () {
      expect(commuteBox(const SearchFilters(), home), isNull);
      expect(commuteBox(const SearchFilters(radiusKm: 5), null), isNull);
      expect(commuteBox(const SearchFilters(radiusKm: 5), home), isNotNull);
      expect(
        commuteBox(const SearchFilters(sort: SearchSort.nearest), home),
        isNotNull,
      );
    });
  });

  group('applyCommute', () {
    final near = _job('near', lat: 41.315, lng: 69.285); // < 1 km
    final mid = _job('mid', lat: 41.35, lng: 69.30); // ~4.6 km
    final far = _job('far', lat: 41.45, lng: 69.40); // ~18 km
    final pinless = _job('pinless');

    test('radius keeps only jobs within it (and drops pinless ones)', () {
      final out = applyCommute(
        [far, pinless, mid, near],
        const SearchFilters(radiusKm: 5),
        home,
      );
      expect(out.map((j) => j.id), ['mid', 'near']);
    });

    test('nearest orders by distance, pinless last', () {
      final out = applyCommute(
        [far, pinless, mid, near],
        const SearchFilters(sort: SearchSort.nearest),
        home,
      );
      expect(out.map((j) => j.id), ['near', 'mid', 'far', 'pinless']);
    });

    test('no home point → untouched', () {
      final list = [far, near];
      expect(
        applyCommute(list, const SearchFilters(radiusKm: 2), null),
        same(list),
      );
    });
  });
}

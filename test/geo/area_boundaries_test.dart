import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/jobs/domain/job.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'offline HDX boundaries separate the capital, oblast and cities, with coarse output',
    () async {
      final near = await locateArea(39.773245, 64.421033);
      expect(
        near,
        const LocalArea(
          region: 'Buxoro',
          district: 'Buxoro',
          lat: 39.77,
          lng: 64.42,
        ),
      );
      expect((await locateArea(41.31108, 69.2797))?.region, 'Toshkent shahri');
      expect((await locateArea(41.468, 69.586))?.region, 'Toshkent viloyati');
      expect((await locateArea(39.6542, 66.9597))?.region, 'Samarqand');
      expect(
        await locateArea(42.88, 59.2).then((a) => a?.region),
        "Qoraqalpog'iston",
      );
      expect(await locateArea(42.9, 69.6), isNull);
      expect(await locateArea(double.nan, 68), isNull);
    },
  );
  test(
    'aliases and location levels include city-only jobs while keeping the capital separate',
    () {
      const here = LocalArea(
        region: 'Buxoro',
        district: 'Buxoro',
        lat: 39.77,
        lng: 64.42,
      );
      Job job(String city, {double? lat, double? lng}) => Job(
        id: '1',
        title: 'a',
        companyId: 'b',
        companyName: 'c',
        city: city,
        lat: lat,
        lng: lng,
      );
      expect(localityTier(job('Бухара', lat: 39.78, lng: 64.42), here), 0);
      expect(localityTier(job('Bukhara'), here), 1);
      expect(localityTier(job('Kogon', lat: 39.72, lng: 64.55), here), 2);
      expect(localityTier(job('Gʻijduvon'), here), 3);
      expect(localityTier(job('Toshkent'), here), 4);
      expect(areaFromName('Ташкент')?.region, 'Toshkent shahri');
      expect(areaFromName('Ташкентская область')?.region, 'Toshkent viloyati');
      expect(areaFromName('Тошкент вилояти')?.region, 'Toshkent viloyati');
      expect(areaFromName('Unknown'), isNull);
      expect(LocalArea.fromJson(here.toJson()), here);
      expect(
        LocalArea.fromJson({...here.toJson(), 'district': 'Sergeli'}),
        isNull,
      );
      expect(LocalArea.fromJson({...here.toJson(), 'lng': 0}), isNull);
    },
  );
}

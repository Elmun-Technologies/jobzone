import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/search/domain/filter_snapshot.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';
import 'package:jobzone/features/search/domain/saved_search.dart';

void main() {
  test('round trips a daily search with facets and a radius', () {
    final f = const SearchFilters(
      query: 'chef',
      city: 'Buxoro',
      jobTypes: {'part_time', 'full_time'},
      titles: {'Chef'},
      driverLicenses: {'B'},
      schedulePatterns: {'5_2'},
      nightShift: true,
      womenFriendly: true,
      formalizations: {'employment_contract'},
      experienceLevels: {'entry'},
      workingModels: {'onsite'},
      salaryMin: 100000,
      salaryMax: 300000,
      postedWithin: 3,
      radiusKm: 5,
      sort: SearchSort.nearest,
    ).copyWith(salaryPeriods: {'day'});
    final m = snapshotFilters(f, '39.77,64.42');
    final s = SavedSearch.fromMap({
      'id': '1',
      'keywords': f.query,
      'city': f.city,
      'daily_pay': true,
      'filters': m,
    });
    final r = restoreFilters(s);
    expect(r.isDaily, isTrue);
    expect(r.query, 'chef');
    expect(r.city, 'Buxoro');
    expect(snapshotFilters(r, '39.77,64.42'), m);
  });
}

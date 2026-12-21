import 'saved_search.dart';
import 'search_filters.dart';

Map<String, dynamic> snapshotFilters(SearchFilters f, String? coarseOrigin) => {
  ...f.extra,
  for (final entry in {
    'jobTypes': f.jobTypes,
    'experienceLevels': f.experienceLevels,
    'workingModels': f.workingModels,
    'schedulePatterns': f.schedulePatterns,
    'formalizations': f.formalizations,
    'driverLicenses': f.driverLicenses,
    'titles': f.titles,
    'salaryPeriods': f.isDaily ? <String>{} : f.salaryPeriods,
  }.entries)
    if (entry.value.isNotEmpty) entry.key: entry.value.toList()..sort(),
  if (f.salaryMin != null && f.salaryMin! > 0)
    'salaryMin': f.salaryMin!.round().toString(),
  if (f.salaryMax != null && f.salaryMax! > 0)
    'salaryMax': f.salaryMax!.round().toString(),
  if (f.postedWithin != null) 'postedWithin': f.postedWithin.toString(),
  if (f.womenFriendly) 'women': '1',
  if (f.nightShift) 'night': '1',
  if (f.disabilityFriendly) 'disability': '1',
  if (f.sort != SearchSort.local)
    'sort': switch (f.sort) {
      SearchSort.newest => 'recent',
      SearchSort.salaryHigh => 'salary',
      _ => f.sort.name,
    },
  if (f.radiusKm != null) 'r': f.radiusKm.toString(),
  if (coarseOrigin != null &&
      (f.radiusKm != null || f.sort == SearchSort.nearest))
    'near': coarseOrigin,
};

SearchFilters restoreFilters(SavedSearch s) {
  final m = s.filters;
  Set<String> many(String key, [String? one]) {
    final value = m[key];
    if (value is List) return value.whereType<String>().toSet();
    return one != null && m[one] is String ? {m[one] as String} : <String>{};
  }

  int? n(String key) => int.tryParse(m[key]?.toString() ?? '');
  return SearchFilters(
    query: s.keywords ?? '',
    city: s.city,
    extra: {
      for (final k in [
        'category',
        'verified',
        'region',
        'salaryShown',
        'currency',
        'view',
      ])
        if (m.containsKey(k)) k: m[k],
    },
    jobTypes: many('jobTypes', 'jobType'),
    experienceLevels: many('experienceLevels', 'experienceLevel'),
    workingModels: many('workingModels', 'workingModel'),
    schedulePatterns: many('schedulePatterns', 'schedule'),
    formalizations: m['formal'] == '1'
        ? {'employment_contract'}
        : many('formalizations'),
    driverLicenses: many('driverLicenses'),
    titles: many('titles'),
    womenFriendly: m['women'] == '1',
    nightShift: m['night'] == '1',
    disabilityFriendly: m['disability'] == '1',
    postedWithin: n('postedWithin'),
    radiusKm: n('r'),
    sort: switch (m['sort']) {
      'recent' => SearchSort.newest,
      'salary' => SearchSort.salaryHigh,
      'salaryLow' => SearchSort.salaryLow,
      'nearest' => SearchSort.nearest,
      _ => SearchSort.local,
    },
  ).copyWith(
    salaryPeriods: s.dailyPay ? {'day'} : many('salaryPeriods'),
    salaryMin: n('salaryMin'),
    salaryMax: n('salaryMax'),
  );
}

/// Automatic local order falls back to freshness without a known area.
/// `nearest` orders by straight-line distance from the seeker's home point
/// (jobs without an exact address last); it needs a home point to mean
/// anything, so the UI only offers it once one is set.
enum SearchSort { local, newest, salaryHigh, salaryLow, nearest }

/// Shared criteria for the results list, map and live filter count.
class SearchFilters {
  const SearchFilters({
    this.extra = const {},
    this.mapBounds,
    this.query = '',
    this.jobTypes = const {},
    this.experienceLevels = const {},
    this.workingModels = const {},
    this.schedulePatterns = const {},
    this.formalizations = const {},
    this.driverLicenses = const {},
    this._salaryPeriods = const {},
    this.titles = const {},
    this.salaryMin,
    this.salaryMax,
    this.postedWithin,
    this.city,
    this.womenFriendly = false,
    this.nightShift = false,
    this.disabilityFriendly = false,
    this.sort = SearchSort.local,
    this.radiusKm,
  });

  /// Map-only query window. Never saved as a home or profile location.
  final ({double south, double west, double north, double east})? mapBounds;
  final Map<String, dynamic> extra;
  final String query;
  final Set<String> jobTypes;
  final Set<String> experienceLevels;
  final Set<String> workingModels;
  final Set<String> schedulePatterns;
  final Set<String> formalizations;

  /// Driver-license categories the job requires (Uzbek classes A/B/C/…). A job
  /// matches when it requires any of the selected classes.
  final Set<String> driverLicenses;

  final Set<String> _salaryPeriods;

  /// A daily quote is a separate set of results. Never interpret a daily
  /// payout schedule, temporary contract or amount as a daily rate.
  bool get isDaily => _salaryPeriods.contains('day');

  /// A legacy mixed selection containing day is an explicit daily search.
  Set<String> get salaryPeriods => isDaily ? const {'day'} : _salaryPeriods;

  /// Amounts in two different pay periods are not comparable. Keep the
  /// location, query, sort and job attributes, but drop stale price bounds.
  SearchFilters withDailyPay(bool enabled) => enabled == isDaily
      ? this
      : copyWith(
          salaryPeriods: enabled ? const {'day'} : const {},
          clearSalary: true,
        );
  final Set<String> titles;
  final num? salaryMin;
  final num? salaryMax;

  /// "Posted within the last N days" (1 / 3 / 7 / 30), or null for any time.
  final int? postedWithin;
  final String? city;

  /// Quick-find facets (set by the Home "collection" presets): women-friendly
  /// roles and night-shift work.
  final bool womenFriendly;
  final bool nightShift;
  final bool disabilityFriendly;
  final SearchSort sort;

  /// "Within N km of my home" (one of `kCommuteRadiiKm`), or null for any
  /// distance. Ignored while the seeker has no home point.
  final int? radiusKm;

  /// Local is the automatic order. Choosing Newest explicitly must remain
  /// distinct, even when no location was available at the time.
  bool get canPrioritizeArea => radiusKm == null && (city?.isEmpty ?? true);
  bool get useLocalOrder => sort == SearchSort.local && canPrioritizeArea;

  /// Number of active facet filters (excludes the free-text query & sort).
  int get activeCount =>
      jobTypes.length +
      experienceLevels.length +
      workingModels.length +
      schedulePatterns.length +
      formalizations.length +
      driverLicenses.length +
      salaryPeriods.length +
      titles.length +
      ((salaryMin != null || salaryMax != null) ? 1 : 0) +
      (postedWithin != null ? 1 : 0) +
      (city != null && city!.isNotEmpty ? 1 : 0) +
      (womenFriendly ? 1 : 0) +
      (nightShift ? 1 : 0) +
      (disabilityFriendly ? 1 : 0) +
      (radiusKm != null ? 1 : 0);

  SearchFilters copyWith({
    ({double south, double west, double north, double east})? mapBounds,
    String? query,
    Set<String>? jobTypes,
    Set<String>? experienceLevels,
    Set<String>? workingModels,
    Set<String>? schedulePatterns,
    Set<String>? formalizations,
    Set<String>? driverLicenses,
    Set<String>? salaryPeriods,
    Set<String>? titles,
    num? salaryMin,
    num? salaryMax,
    bool clearSalary = false,
    int? postedWithin,
    bool clearPostedWithin = false,
    String? city,
    bool clearCity = false,
    bool? womenFriendly,
    bool? nightShift,
    bool? disabilityFriendly,
    SearchSort? sort,
    int? radiusKm,
    bool clearRadius = false,
  }) => SearchFilters(
    extra: extra,
    mapBounds: mapBounds,
    query: query ?? this.query,
    jobTypes: jobTypes ?? this.jobTypes,
    experienceLevels: experienceLevels ?? this.experienceLevels,
    workingModels: workingModels ?? this.workingModels,
    schedulePatterns: schedulePatterns ?? this.schedulePatterns,
    formalizations: formalizations ?? this.formalizations,
    driverLicenses: driverLicenses ?? this.driverLicenses,
    salaryPeriods: salaryPeriods ?? this.salaryPeriods,
    titles: titles ?? this.titles,
    salaryMin: clearSalary ? null : (salaryMin ?? this.salaryMin),
    salaryMax: clearSalary ? null : (salaryMax ?? this.salaryMax),
    postedWithin: clearPostedWithin
        ? null
        : (postedWithin ?? this.postedWithin),
    city: clearCity ? null : (city ?? this.city),
    womenFriendly: womenFriendly ?? this.womenFriendly,
    nightShift: nightShift ?? this.nightShift,
    disabilityFriendly: disabilityFriendly ?? this.disabilityFriendly,
    sort: sort ?? this.sort,
    radiusKm: clearRadius ? null : (radiusKm ?? this.radiusKm),
  );
}

/// Serializable payload sent to the `search-jobs` Edge Function.
class SearchQuery {
  const SearchQuery({
    required this.q,
    required this.filters,
    required this.sort,
    this.limit = 30,
    this.offset = 0,
  });

  final String q;
  final List<String> filters;
  final List<String> sort;
  final int limit;
  final int offset;

  Map<String, dynamic> toJson() => {
    'q': q,
    'filters': filters,
    'sort': sort,
    'limit': limit,
    'offset': offset,
  };

  factory SearchQuery.from(SearchFilters f) {
    String inList(String attr, Set<String> values) =>
        '$attr IN [${values.map((e) => '"$e"').join(',')}]';

    final filters = <String>[
      if (f.isDaily)
        'salary_period = "day"'
      else if (f.salaryPeriods.isNotEmpty)
        inList('salary_period', f.salaryPeriods)
      else
        '(salary_period != "day" OR salary_period IS NULL OR salary_period NOT EXISTS)',
      if (f.jobTypes.isNotEmpty) inList('job_type', f.jobTypes),
      if (f.experienceLevels.isNotEmpty)
        inList('experience_level', f.experienceLevels),
      if (f.workingModels.isNotEmpty) inList('working_model', f.workingModels),
      if (f.schedulePatterns.isNotEmpty)
        inList('schedule_pattern', f.schedulePatterns),
      if (f.formalizations.isNotEmpty)
        inList('formalization', f.formalizations),
      if (f.salaryMin != null) 'salary_max >= ${f.salaryMin}',
      if (f.salaryMax != null) 'salary_min <= ${f.salaryMax}',
      if (f.city != null && f.city!.isNotEmpty) 'city = "${f.city}"',
      if (f.womenFriendly) 'women_friendly = true',
      if (f.nightShift) 'night_shift = true',
      if (f.disabilityFriendly) 'disability_friendly = true',
    ];

    final sort = switch (f.sort) {
      SearchSort.local || SearchSort.newest => ['posted_at:desc'],
      SearchSort.salaryHigh => ['salary_max:desc'],
      SearchSort.salaryLow => ['salary_min:asc'],
      // Meili has no home point; the legacy path falls back to newest.
      SearchSort.nearest => ['posted_at:desc'],
    };

    return SearchQuery(q: f.query, filters: filters, sort: sort);
  }
}

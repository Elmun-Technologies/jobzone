import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/feed/application/for_you_providers.dart';
import 'package:jobzone/features/jobs/data/jobs_repository_impl.dart';
import 'package:jobzone/features/jobs/data/mock_jobs.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/search/data/saved_searches_repository.dart';
import 'package:jobzone/features/search/data/search_repository.dart';
import 'package:jobzone/features/search/domain/saved_search.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';
import 'package:jobzone/features/subscriptions/data/subscription_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _day = Job(
  id: 'rate-day',
  title: 'Fixture cook',
  companyId: 'fixture-shop',
  companyName: 'Fixture cafe',
  categoryName: 'Fixture trade',
  salaryPeriod: 'day',
  payoutFrequency: 'monthly',
);
final _otherRates = [
  for (final period in ['shift', 'month', 'hour', 'week'])
    _day.copyWith(
      id: 'rate-$period',
      salaryPeriod: period,
      salaryMin: 100000,
      payoutFrequency: 'daily',
    ),
  const Job(
    id: 'rate-null',
    title: 'Fixture cook',
    companyId: 'fixture-shop',
    companyName: 'Fixture cafe',
    categoryName: 'Fixture trade',
    payoutFrequency: 'daily',
    salaryMin: 100000,
  ),
];
final _fixtures = [_day, ..._otherRates];

class _LegacyCollection extends Fake implements SubscriptionRepository {
  @override
  Future<List<String>> collectionJobIds(String key) async => [
    for (final job in _fixtures) job.id,
  ];
}

void main() {
  late ProviderContainer c;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    mockJobs.addAll(_fixtures);
    addTearDown(() => mockJobs.removeWhere(_fixtures.contains));
    c = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        forYouPoolProvider.overrideWith((_) async => _fixtures),
        subscriptionRepositoryProvider.overrideWithValue(_LegacyCollection()),
      ],
    );
    addTearDown(c.dispose);
  });

  test(
    'classification uses the quoted day rate alone, even without a salary figure',
    () async {
      final repo = c.read(searchRepositoryProvider);
      const general = SearchFilters(query: 'Fixture');
      const daily = SearchFilters(query: 'Fixture', salaryPeriods: {'day'});
      expect(await repo.search(general), unorderedEquals(_otherRates));
      expect(await repo.count(general), _otherRates.length);
      expect(
        (await repo.mapPage(general, 0)).jobs,
        unorderedEquals(_otherRates),
      );
      expect(await repo.search(daily), [_day]);
      expect(await repo.count(daily), 1);
      expect((await repo.mapPage(daily, 0)).jobs, [_day]);
      final shift = await repo.search(
        general.copyWith(salaryPeriods: {'shift'}),
      );
      expect(shift.single.salaryPeriod, 'shift');
    },
  );

  test(
    'browse and recommendation pools exclude daily jobs before ranking or paging',
    () async {
      final jobs = c.read(jobsRepositoryProvider);
      expect(await jobs.byCategory('Fixture trade'), _otherRates);
      expect(
        (await jobs.categoryCounts())['Fixture trade'],
        _otherRates.length,
      );
      expect(
        await jobs.jobsPage(
          offset: mockJobs.length - _fixtures.length,
          limit: 1,
        ),
        [_otherRates.first],
      );
      expect(await jobs.recommended(limit: 100), isNot(contains(_day)));
      expect(await jobs.recent(limit: 100), isNot(contains(_day)));
      expect(await jobs.suggested(limit: 100), isNot(contains(_day)));
      expect(
        await c.read(forYouJobsProvider.future),
        unorderedEquals(_otherRates),
      );
      expect(await c.read(collectionJobsProvider('all').future), _otherRates);
      expect(await jobs.byCompany('fixture-shop'), _fixtures);
      expect(await jobs.byId(_day.id), _day);
      expect(await jobs.bookmarkedByIds([_day.id]), [_day]);
    },
  );

  test(
    'saved searches preserve the opt-in and still require usable criteria',
    () async {
      final searches = c.read(savedSearchesControllerProvider.notifier);
      await c.read(savedSearchesControllerProvider.future);
      await searches.add(name: 'General', city: 'Tashkent');
      await searches.add(name: 'Daily', keywords: 'cook', dailyPay: true);
      final stored = c.read(savedSearchesControllerProvider).requireValue;
      expect(stored.map((item) => item.dailyPay), [true, false]);
      expect(SavedSearch.fromMap({'id': 'legacy'}).dailyPay, isFalse);
      expect(
        SavedSearch.fromMap({'id': 'daily', 'daily_pay': true}).dailyPay,
        isTrue,
      );
      await expectLater(
        searches.add(name: 'Daily', keywords: ' %_ ', dailyPay: true),
        throwsArgumentError,
      );
      expect(
        c.read(savedSearchesControllerProvider).requireValue,
        hasLength(2),
      );
    },
  );
}

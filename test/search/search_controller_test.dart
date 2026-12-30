import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/search/application/recent_searches.dart';
import 'package:jobzone/features/search/application/search_controller.dart';
import 'package:jobzone/features/search/application/search_suggestions.dart';
import 'package:jobzone/features/search/data/search_repository.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _ControlledRepository implements SearchRepository {
  final queries = <String>[];
  final requests = <Completer<List<Job>>>[];
  final pages = <Completer<({List<Job> jobs, int? nextOffset})>>[];

  @override
  Future<List<Job>> search(SearchFilters filters, {LocalArea? area}) {
    queries.add(filters.query);
    final response = Completer<List<Job>>();
    requests.add(response);
    return response.future;
  }

  @override
  Future<({List<Job> jobs, int? nextOffset})> mapPage(
    SearchFilters filters,
    int offset, {
    int pageSize = 1000,
  }) {
    final page = Completer<({List<Job> jobs, int? nextOffset})>();
    pages.add(page);
    return page.future;
  }

  @override
  Future<int> count(SearchFilters filters) async => 0;
}

const job = Job(
  id: 'a',
  title: 'Oʻqituvchi',
  companyId: 'x',
  companyName: 'Maktab',
);

void main() {
  late _ControlledRepository repo;
  late ProviderContainer container;
  setUp(() async {
    SharedPreferences.setMockInitialValues({
      CacheKeys.recentSearches: <String>[
        " O'qituvchi ",
        'oʻqituvchi',
        '   ',
        'Haydovchi',
        'contact@example.com',
        '+998 (90) 123 45 67',
      ],
    });
    final prefs = await SharedPreferences.getInstance();
    repo = _ControlledRepository();
    container = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        searchRepositoryProvider.overrideWithValue(repo),
      ],
    );
  });
  tearDown(() => container.dispose());

  test(
    'closing or replacing the map cancels further paging of a stale query',
    () async {
      final old = mapJobsProvider(const SearchFilters(query: 'old'));
      final subscription = container.listen(old, (_, _) {});
      expect(repo.pages, hasLength(1));
      subscription.close();
      await container.pump();
      final current = mapJobsProvider(const SearchFilters(query: 'new'));
      container.listen(current, (_, _) {});
      repo.pages.first.complete((jobs: [job], nextOffset: 1000));
      repo.pages[1].complete((jobs: <Job>[], nextOffset: null));
      await container.pump();
      expect(repo.pages, hasLength(2));
      expect((await container.read(current.future)).jobs, isEmpty);
    },
  );

  test(
    'the latest query wins over a slow initial response and stale errors',
    () async {
      final ctrl = container.read(searchControllerProvider.notifier);
      final first = ctrl.setQuery('O');
      final second = ctrl.setQuery('Oqituvchi');
      expect(repo.queries, ['', 'O', 'Oqituvchi']);
      repo.requests.last.complete([job]);
      await second;
      repo.requests[0].complete([]);
      repo.requests[1].completeError(Exception('old error'));
      await first;
      await container.pump();
      expect(container.read(searchControllerProvider).requireValue, [job]);
      expect(ctrl.filters.query, 'Oqituvchi');
    },
  );

  test(
    'clear, retry and remove facets keep the right query and sort',
    () async {
      final ctrl = container.read(searchControllerProvider.notifier);
      repo.requests.first.complete([]);
      await container.read(searchControllerProvider.future);
      final filtered = ctrl.applyFilters(
        const SearchFilters(
          city: 'Tashkent',
          query: 'Chef',
          sort: SearchSort.salaryHigh,
        ),
      );
      final clear = ctrl.setQuery('');
      repo.requests.last.completeError(Exception('offline'));
      await clear;
      repo.requests[1].complete([job]);
      await filtered;
      expect(container.read(searchControllerProvider).hasError, isTrue);
      expect(ctrl.filters.city, 'Tashkent');
      final retry = ctrl.retry();
      repo.requests.last.complete([]);
      await retry;
      expect(repo.queries.last, '');
      expect(ctrl.filters.activeCount, 1);
      final next = ctrl.setQuery('  Teacher  ');
      repo.requests.last.complete([job]);
      await next;
      final widen = ctrl.clearFacets();
      repo.requests.last.complete([job]);
      await widen;
      expect(ctrl.filters.activeCount, 0);
      expect(ctrl.filters.query, 'Teacher');
      expect(ctrl.filters.sort, SearchSort.salaryHigh);
    },
  );

  test(
    'recent queries normalize variants, cap at eight, remove, clear and persist',
    () {
      final ctrl = container.read(recentSearchesProvider.notifier);
      expect(container.read(recentSearchesProvider), [
        "O'qituvchi",
        'Haydovchi',
      ]);
      ctrl.add('  OʻQITUVCHI  ');
      expect(container.read(recentSearchesProvider), [
        'OʻQITUVCHI',
        'Haydovchi',
      ]);
      ctrl.remove('Haydovchi');
      expect(container.read(recentSearchesProvider), ['OʻQITUVCHI']);
      for (var i = 0; i < 10; i++) {
        ctrl.add('Job    $i');
      }
      expect(
        container.read(recentSearchesProvider),
        List.generate(8, (i) => 'Job ${9 - i}'),
      );
      ctrl.clear();
      expect(container.read(recentSearchesProvider), isEmpty);
      expect(
        container
            .read(sharedPreferencesProvider)
            .getStringList(CacheKeys.recentSearches),
        isEmpty,
      );
    },
  );

  test('contact details never enter stored history, including old entries', () {
    final ctrl = container.read(recentSearchesProvider.notifier);
    for (final text in [
      '@user',
      'user@example.com',
      't.me/jobs',
      'www.example.com',
      '998 90 123 45 67',
      'Call 123-45-67',
      'a' * 121,
    ]) {
      ctrl.add(text);
    }
    expect(
      container
          .read(sharedPreferencesProvider)
          .getStringList(CacheKeys.recentSearches),
      ["O'qituvchi", 'Haydovchi'],
    );
  });

  test(
    'account changes reset the active search and isolate previous queries',
    () async {
      final prefs = container.read(sharedPreferencesProvider);
      var id = 'one';
      final accounts = ProviderContainer(
        overrides: [
          currentUserIdProvider.overrideWith((ref) => id),
          sharedPreferencesProvider.overrideWithValue(prefs),
          searchRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(accounts.dispose);
      final history = accounts.read(recentSearchesProvider.notifier);
      final search = accounts.read(searchControllerProvider.notifier);
      expect(accounts.read(recentSearchesProvider), isEmpty);
      history.add('Teacher');
      final pending = search.setQuery('Teacher');
      id = 'two';
      accounts.invalidate(currentUserIdProvider);
      expect(accounts.read(recentSearchesProvider), isEmpty);
      accounts.read(searchControllerProvider);
      expect(search.filters.query, isEmpty);
      history.add('Builder');
      repo.requests.last.complete([]);
      repo.requests[1].complete([job]);
      await pending;
      expect(accounts.read(searchControllerProvider).requireValue, isEmpty);
      id = 'one';
      accounts.invalidate(currentUserIdProvider);
      expect(accounts.read(recentSearchesProvider), ['Teacher']);
    },
  );

  test(
    'suggestions match accents, rank prefixes first and never repeat the query',
    () {
      final suggestions = searchSuggestions(
        query: 'Ўқ',
        history: ['Katta oʻqituvchi', 'OQ'],
        jobs: [
          job,
          job.copyWith(title: "O'qituvchi"),
          job.copyWith(title: 'Oq uy', status: 'closed'),
        ],
      );
      expect(suggestions.map((s) => s.text), [
        'Oʻqituvchi',
        'Katta oʻqituvchi',
      ]);
      expect(
        searchSuggestions(
          query: 'mak',
          history: const [],
          jobs: [job],
        ).single.kind,
        SuggestionKind.company,
      );
      expect(
        searchSuggestions(query: '', history: const ['Oqituvchi'], jobs: [job]),
        isEmpty,
      );
    },
  );
}

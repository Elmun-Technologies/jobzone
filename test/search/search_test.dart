import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/search/data/search_repository.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';

void main() {
  group('SearchQuery.from', () {
    test('builds Meilisearch filters and sort', () {
      final q = SearchQuery.from(
        const SearchFilters(
          query: 'flutter',
          jobTypes: {'full_time'},
          salaryMin: 1000,
          sort: SearchSort.salaryHigh,
        ),
      );
      expect(q.q, 'flutter');
      expect(q.filters, contains('job_type IN ["full_time"]'));
      expect(q.filters, contains('salary_max >= 1000'));
      expect(q.sort, ['salary_max:desc']);
    });
  });

  group('SearchRepository (offline)', () {
    late ProviderContainer container;
    setUp(() => container = ProviderContainer());
    tearDown(() => container.dispose());

    test('filters by free-text query', () async {
      final repo = container.read(searchRepositoryProvider);
      final res = await repo.search(const SearchFilters(query: 'designer'));
      expect(res, isNotEmpty);
      expect(
        res.every(
          (j) =>
              j.title.toLowerCase().contains('designer') ||
              j.companyName.toLowerCase().contains('designer'),
        ),
        isTrue,
      );
    });

    test('mixed words span category, company and title before count', () async {
      final repo = container.read(searchRepositoryProvider);
      const filters = SearchFilters(query: 'Engineering acme ФЛУТТЕР');
      final jobs = await repo.search(filters);
      expect(jobs.map((j) => j.id), ['mock-1', 'mock-5']);
      expect(await repo.count(filters), jobs.length);
      expect(
        await repo.search(filters.copyWith(query: 'acme product')),
        isEmpty,
      );
      expect(await repo.search(filters.copyWith(city: 'Buxoro')), isEmpty);
    });

    test('filters by job type', () async {
      final repo = container.read(searchRepositoryProvider);
      final res = await repo.search(
        const SearchFilters(jobTypes: {'internship'}),
      );
      expect(res, isNotEmpty);
      expect(res.every((j) => j.jobType == 'internship'), isTrue);
    });

    test('filters by driver license (any selected)', () async {
      final repo = container.read(searchRepositoryProvider);
      final res = await repo.search(const SearchFilters(driverLicenses: {'C'}));
      expect(res, isNotEmpty);
      expect(res.every((j) => j.driverLicenses.contains('C')), isTrue);
    });

    test('count matches search result length', () async {
      final repo = container.read(searchRepositoryProvider);
      const f = SearchFilters(jobTypes: {'internship'});
      final total = await repo.count(f);
      final res = await repo.search(f);
      expect(total, res.length);
      expect(total, greaterThan(0));
    });

    test('sorts by highest pay', () async {
      final repo = container.read(searchRepositoryProvider);
      final res = await repo.search(
        const SearchFilters(sort: SearchSort.salaryHigh),
      );
      for (var i = 0; i + 1 < res.length; i++) {
        expect((res[i].salaryMax ?? 0) >= (res[i + 1].salaryMax ?? 0), isTrue);
      }
    });
  });
}

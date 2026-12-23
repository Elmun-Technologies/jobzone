import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/features/feed/application/for_you_providers.dart';
import 'package:jobzone/features/geo/application/local_area_controller.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/jobs/application/jobs_providers.dart';
import 'package:jobzone/features/jobs/application/paginated_jobs_notifier.dart';
import 'package:jobzone/features/jobs/data/jobs_repository_impl.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/domain/jobs_repository.dart';
import 'package:jobzone/features/jobs/presentation/util/job_map.dart';
import 'package:jobzone/features/search/application/search_controller.dart';
import 'package:jobzone/features/search/data/search_repository.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart'
    show PostgrestException, SupabaseClient;

const _area = LocalArea(
  region: 'Samarqand',
  district: 'Urgut',
  lat: 39.42121,
  lng: 67.24344,
);
const _north = LocalArea(region: 'Toshkent shahri');
const _here = Job(
  id: 'local',
  title: 'Teacher',
  companyId: 'local',
  companyName: 'School',
  region: 'Samarqand',
  district: 'Urgut',
);
const _elsewhere = Job(
  id: 'remote',
  title: 'Teacher',
  companyId: 'remote',
  companyName: 'Centre',
  region: 'Toshkent shahri',
);

class _DelayedPages implements JobsRepository {
  final requests =
      <({LocalArea? area, int offset, Completer<List<Job>> result})>[];

  @override
  Future<List<Job>> jobsPage({
    required int offset,
    required int limit,
    bool recentFirst = true,
    LocalArea? area,
  }) {
    final result = Completer<List<Job>>();
    requests.add((area: area, offset: offset, result: result));
    return result.future;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late SharedPreferences prefs;
  setUp(() async {
    SharedPreferences.setMockInitialValues({
      CacheKeys.dismissedJobs: <String>['archived'],
    });
    prefs = await SharedPreferences.getInstance();
  });

  test(
    'structured addresses label the card and place pinless jobs in the right region',
    () {
      const khorezm = LocalArea(region: 'Xorazm');
      final job = _here.copyWith(region: 'Xorazm', district: 'Shovot');
      expect(job.locationText, 'Shovot, Xorazm');
      expect(areaMapCenter(khorezm)!.longitude, closeTo(60.63, .02));
      expect(jobMapPoint(job), isNull);
      expect(
        jobMapPoint(
          Job.fromMap({'id': 'estimated', 'map_lat': 41.5, 'map_lng': 60.63}),
        )!.longitude,
        60.63,
      );
      expect(jobMapPoint(job.copyWith(lat: 41.7, lng: 60.4))!.longitude, 60.4);
    },
  );

  group('local feed requests', () {
    late ProviderContainer container;
    late List<({Uri uri, Object? body})> calls;
    late FutureOr<Object> Function(Uri uri) response;
    late LocalArea? area;
    int? mapCount;
    setUp(() async {
      calls = [];
      area = _area;
      mapCount = null;
      response = (uri) => [
        {'id': 'first', 'region': 'Toshkent shahri'},
        {'id': 'second', 'region': 'Samarqand'},
      ];
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(() => server.close(force: true));
      server.listen((request) async {
        final body = await utf8.decoder.bind(request).join();
        calls.add((
          uri: request.uri,
          body: body.isEmpty ? null : jsonDecode(body),
        ));
        final data = await response(request.uri);
        request.response.headers.contentType = ContentType.json;
        if (data is Map) request.response.statusCode = 404;
        if (mapCount != null && data is List) {
          final start = int.parse(request.uri.queryParameters['offset'] ?? '0');
          request.response.headers.set(
            'content-range',
            '$start-${start + data.length - 1}/$mapCount',
          );
        }
        request.response.write(jsonEncode(data));
        await request.response.close();
      });
      final client = SupabaseClient('http://127.0.0.1:${server.port}', 'test');
      addTearDown(client.dispose);
      container = ProviderContainer(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          localAreaProvider.overrideWith((ref) => area),
          jobsRepositoryProvider.overrideWith(
            (ref) => JobsRepositoryImpl(ref, client: client),
          ),
          searchRepositoryProvider.overrideWith(
            (ref) => SearchRepository(ref, client: client),
          ),
        ],
      );
      addTearDown(container.dispose);
    });

    test(
      'rank in SQL before the page limit, retain RPC order and only send coarse coordinates',
      () async {
        final recent = await container.read(recentJobsProvider.future);
        expect(recent.map((job) => job.id), ['first', 'second']);
        await container.read(recommendedJobsProvider.future);
        await container.read(suggestedJobsProvider.future);
        final jobs = container.read(jobsRepositoryProvider);
        await jobs.byCategory('Teacher', area: _area);
        await jobs.jobsPage(offset: 20, limit: 20, area: _area);
        await container.read(companyJobsProvider('employer').future);
        expect(calls.map((e) => e.uri.pathSegments.last), [
          'local_job_feed',
          'local_recommended_jobs',
          'local_job_feed',
          'local_job_feed',
          'local_job_feed',
          'local_job_feed',
        ]);
        for (final call in calls) {
          expect(call.uri.queryParameters.containsKey('order'), isFalse);
          expect(call.body, {
            'p_region': 'Samarqand',
            'p_district': 'Urgut',
            'p_lat': 39.42,
            'p_lng': 67.24,
          });
        }
        for (final call in calls.take(5)) {
          expect(call.uri.queryParameters['salary_period'], 'isdistinct.day');
        }
        // Company detail includes every open vacancy, regardless of pay period.
        expect(
          calls[5].uri.queryParameters.containsKey('salary_period'),
          isFalse,
        );
        expect(calls[0].uri.queryParameters, containsPair('limit', '10'));
        expect(
          calls[0].uri.queryParameters,
          containsPair('id', 'not.in.(archived)'),
        );
        expect(calls[1].uri.queryParameters, containsPair('limit', '30'));
        expect(
          calls[3].uri.queryParameters,
          containsPair('category_name', 'eq.Teacher'),
        );
        expect(calls[4].uri.queryParameters, containsPair('offset', '20'));
        expect(
          calls[5].uri.queryParameters,
          containsPair('company_id', 'eq.employer'),
        );
        area = null;
        container.invalidate(localAreaProvider);
        await container.read(recentJobsProvider.future);
        expect(calls.last.uri.pathSegments.last, 'job_feed');
        expect(
          calls.last.uri.queryParameters['order'],
          contains('posted_at.desc'),
        );
      },
    );

    test(
      'keywords and facets reach the ranked source, explicit location or order wins',
      () async {
        final search = container.read(searchRepositoryProvider);
        const filters = SearchFilters(query: 'Ўқитувчи', nightShift: true);
        await search.search(filters, area: area);
        expect(calls.single.uri.pathSegments.last, 'local_job_feed');
        expect(
          calls.single.uri.queryParameters['search_text'],
          contains('oqituvchi'),
        );
        expect(
          calls.single.uri.queryParameters,
          containsPair('night_shift', 'eq.true'),
        );
        expect(calls.single.uri.queryParameters, containsPair('limit', '60'));
        expect(calls.single.uri.queryParameters.containsKey('order'), isFalse);
        for (final override in [
          filters.copyWith(city: 'Andijan'),
          filters.copyWith(radiusKm: 5),
          for (final sort in [
            SearchSort.newest,
            SearchSort.salaryHigh,
            SearchSort.salaryLow,
            SearchSort.nearest,
          ])
            filters.copyWith(sort: sort),
        ]) {
          await search.search(override, area: area);
          expect(calls.last.uri.pathSegments.last, 'job_search_feed');
          expect(calls.last.uri.queryParameters.containsKey('order'), isTrue);
        }
        expect(
          calls[1].uri.queryParameters['city'],
          'in.("Andijan","Andijon","Andijon shahri")',
        );
        expect(
          calls[4].uri.queryParameters['order'],
          contains('salary_max.desc'),
        );
      },
    );

    test(
      'map loads beyond 2000 on request, retries without losing pins or filters',
      () async {
        mapCount = 2002;
        var fail = true;
        response = (uri) {
          final start = int.parse(uri.queryParameters['offset'] ?? '0');
          if (start == 2000) {
            if (fail) return {'code': 'offline', 'message': 'retry'};
            return [
              {'id': 'job-1999'},
              {'id': 'job-2001'},
            ];
          }
          return [
            for (var i = 0; i < 1000; i++) {'id': 'job-${start + i}'},
          ];
        };
        const filters = SearchFilters(query: 'chef', nightShift: true);
        final map = mapJobsProvider(filters);
        container.listen(map, (_, _) {});
        final initial = await container.read(map.future);
        final jobs = initial.jobs;
        expect(jobs, hasLength(2000));
        expect(jobs.last.id, 'job-1999');
        expect(calls, hasLength(2));
        expect(initial.nextOffset, 2000);
        final controller = container.read(map.notifier);
        final request = controller.loadMore();
        await controller.loadMore();
        expect(container.read(map).requireValue.loadingMore, isTrue);
        await request;
        final failed = container.read(map).requireValue;
        expect(failed.jobs, same(jobs));
        expect(failed.failed, isTrue);
        fail = false;
        await controller.loadMore();
        final all = container.read(map).requireValue;
        expect(all.jobs, hasLength(2001));
        expect(all.jobs[1999], same(jobs.last));
        expect(all.jobs.last.id, 'job-2001');
        expect(all.nextOffset, isNull);
        await controller.loadMore();
        expect(calls, hasLength(4));
        for (final call in calls) {
          expect(call.uri.queryParameters['id'], 'not.in.(archived)');
          expect(call.uri.pathSegments.last, 'job_map_feed');
          expect(call.uri.queryParameters['night_shift'], 'eq.true');
          expect(call.uri.queryParameters['salary_period'], 'isdistinct.day');
          expect(call.uri.queryParameters['search_text'], contains('chef'));
          expect(call.uri.queryParameters['order'], contains('id.asc'));
          expect(
            call.uri.queryParameters['select'],
            isNot(contains('description')),
          );
        }
        expect(calls.map((c) => c.uri.queryParameters['offset']), [
          '0',
          '1000',
          '2000',
          '2000',
        ]);
      },
    );

    test(
      'list, count and map scope the pay period before pagination',
      () async {
        mapCount = 2002;
        final search = container.read(searchRepositoryProvider);
        for (final daily in [false, true]) {
          calls.clear();
          final filters = SearchFilters(
            query: 'chef',
            titles: const {'cook', 'chef'},
            salaryPeriods: daily ? const {'day'} : const {},
          );
          await search.search(filters, area: area);
          await search.search(filters);
          expect(await search.count(filters), mapCount);
          final page = await search.mapPage(
            filters.copyWith(
              mapBounds: (south: 39.0, west: 64.0, north: 40.0, east: 65.0),
            ),
            1000,
          );
          expect(calls.last.uri.queryParametersAll['map_lat'], [
            'gte.39.0',
            'lte.40.0',
          ]);
          expect(calls.last.uri.queryParametersAll['map_lng'], [
            'gte.64.0',
            'lte.65.0',
          ]);
          expect(page.nextOffset, 1002);
          expect(calls.map((call) => call.uri.pathSegments.last), [
            'local_job_feed',
            'job_search_feed',
            'job_search_feed',
            'job_map_feed',
          ]);
          for (final call in calls) {
            final params = call.uri.queryParameters;
            expect(
              params['salary_period'],
              daily ? 'eq.day' : 'isdistinct.day',
            );
            expect(params['or'], contains('title.ilike.'));
            expect(params['id'], 'not.in.(archived)');
          }
          expect(calls.last.uri.queryParameters['offset'], '1000');
        }
      },
    );

    test(
      'local fallback preserves a daily search and non-daily facets',
      () async {
        final original = response;
        response = (uri) => uri.path.contains('/rpc/')
            ? {'code': 'PGRST202', 'message': 'not deployed'}
            : original(uri);
        final search = container.read(searchRepositoryProvider);
        await search.search(
          const SearchFilters(salaryPeriods: {'day'}),
          area: area,
        );
        expect(calls.map((call) => call.uri.queryParameters['salary_period']), [
          'eq.day',
          'eq.day',
        ]);
        await search.search(const SearchFilters(salaryPeriods: {'shift'}));
        expect(
          calls.last.uri.queryParameters['salary_period'],
          contains('shift'),
        );
      },
    );

    test(
      'general recommendations and category counts exclude daily dismissals',
      () async {
        final jobs = container.read(jobsRepositoryProvider);
        await jobs.recommended();
        expect(
          calls.single.uri.queryParameters['salary_period'],
          'isdistinct.day',
        );
        response = (uri) => uri.path.endsWith('/feed_category_counts')
            ? [
                {'category_name': 'Trade', 'open_jobs': 3},
              ]
            : [];
        expect(await jobs.categoryCounts(), {'Trade': 3});
        expect(
          calls.last.uri.queryParameters['salary_period'],
          'isdistinct.day',
        );
        expect(calls.last.uri.queryParameters['id'], contains('archived'));
        response = (uri) => uri.path.endsWith('/feed_category_counts')
            ? {'code': 'PGRST202', 'message': 'not deployed'}
            : [
                {'category_name': 'Trade'},
              ];
        expect(await jobs.categoryCounts(), {'Trade': 1});
        expect(
          calls.last.uri.queryParameters['salary_period'],
          'isdistinct.day',
        );
      },
    );

    test(
      'direct detail, bookmark and application lookups preserve daily jobs',
      () async {
        final jobs = container.read(jobsRepositoryProvider);
        response = (_) => [
          {'id': 'direct', 'salary_period': 'day'},
        ];
        expect((await jobs.byId('direct'))?.isDaily, isTrue);
        expect((await jobs.byIds(['direct'])).single.isDaily, isTrue);
        expect((await jobs.bookmarkedByIds(['direct'])).single.isDaily, isTrue);
        expect((await jobs.byCompany('shop')).single.isDaily, isTrue);
        for (final call in calls) {
          expect(
            call.uri.queryParameters.containsKey('salary_period'),
            isFalse,
          );
        }
      },
    );

    test(
      'only a missing RPC falls back, keeping facets and reordering the returned page',
      () async {
        final original = response;
        response = (uri) => uri.path.contains('/rpc/')
            ? {'code': 'PGRST202', 'message': 'not deployed'}
            : original(uri);
        final search = container.read(searchRepositoryProvider);
        final jobs = await search.search(
          const SearchFilters(nightShift: true),
          area: area,
        );
        expect(jobs.map((job) => job.id), ['second', 'first']);
        expect(calls.last.uri.pathSegments.last, 'job_feed');
        expect(calls.last.uri.queryParameters['night_shift'], 'eq.true');
        expect(calls.last.uri.queryParameters['id'], 'not.in.(archived)');
        response = (uri) => {'code': '42501', 'message': 'denied'};
        await expectLater(
          search.search(const SearchFilters(), area: area),
          throwsA(isA<PostgrestException>()),
        );
        expect(calls, hasLength(3));
      },
    );
  });

  test(
    'area changes refresh search and home while preserving query, nationwide restores freshness',
    () async {
      LocalArea? area = _area;
      final scope = ProviderContainer(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          localAreaProvider.overrideWith((ref) => area),
        ],
      );
      addTearDown(scope.dispose);
      final ctrl = scope.read(searchControllerProvider.notifier);
      await ctrl.setQuery('Acme');
      expect(
        (await scope.read(searchControllerProvider.future)).first.city,
        'Samarkand',
      );
      expect(
        (await scope.read(recentJobsProvider.future)).first.city,
        'Samarkand',
      );
      area = null;
      scope.invalidate(localAreaProvider);
      expect(
        (await scope.read(searchControllerProvider.future)).first.city,
        'Tashkent',
      );
      expect(
        (await scope.read(recentJobsProvider.future)).first.city,
        'Tashkent',
      );
      expect(ctrl.filters.query, 'Acme');
    },
  );

  test(
    'rotation draws within each tier and retains scarce local jobs across visits',
    () async {
      final scope = ProviderContainer(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          localAreaProvider.overrideWithValue(_area),
          forYouPoolProvider.overrideWith(
            (ref) async => [
              for (var i = 0; i < 25; i++) _elsewhere.copyWith(id: 'remote-$i'),
              _here,
              _here.copyWith(id: 'region', district: 'Narpay'),
            ],
          ),
        ],
      );
      addTearDown(scope.dispose);
      final first = await scope.read(forYouJobsProvider.future);
      scope.read(feedSeedProvider.notifier).next();
      final second = await scope.read(forYouJobsProvider.future);
      for (final draw in [first, second]) {
        expect(draw.map((job) => job.id).take(2), ['local', 'region']);
        expect(draw, hasLength(8));
      }
      final shown = first.skip(2).map((job) => job.id).toSet();
      expect(second.skip(2).where((job) => shown.contains(job.id)), isEmpty);
    },
  );

  test(
    'switching area restarts paging and ignores late completion from previous region',
    () async {
      var area = _area;
      final jobs = _DelayedPages();
      final scope = ProviderContainer(
        overrides: [
          jobsRepositoryProvider.overrideWithValue(jobs),
          localAreaProvider.overrideWith((ref) => area),
        ],
      );
      addTearDown(scope.dispose);
      final pages = paginatedJobsProvider(true);
      scope.listen(pages, (_, _) {});
      await scope.pump();
      expect(jobs.requests.single.area, _area);
      area = _north;
      scope.invalidate(localAreaProvider);
      await scope.pump();
      // Rebuild schedules the new first page for the following microtask.
      await scope.pump();
      expect(jobs.requests, hasLength(2));
      expect(jobs.requests.last.area, _north);
      expect(jobs.requests.last.offset, 0);
      jobs.requests.last.result.complete([_elsewhere]);
      await scope.pump();
      jobs.requests.first.result.complete([_here]);
      await scope.pump();
      expect(scope.read(pages).jobs, [_elsewhere]);
    },
  );
}

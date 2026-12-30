import 'dart:async';

import 'package:flutter/material.dart' hide SearchController;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/widgets/job_card.dart';
import 'package:jobzone/features/search/application/search_controller.dart';
import 'package:jobzone/features/search/data/saved_searches_repository.dart';
import 'package:jobzone/features/search/data/search_repository.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';
import 'package:jobzone/features/search/presentation/explore_page.dart';
import 'package:jobzone/features/search/presentation/filter_page.dart';
import 'package:jobzone/features/search/presentation/map_job_card.dart';
import 'package:jobzone/features/search/presentation/saved_searches_page.dart';
import 'package:jobzone/features/search/presentation/search_page.dart';
import 'package:jobzone/features/search/presentation/widgets/job_pay_tabs.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:jobzone/shared/widgets/jz_map/jz_map.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _daily = Job(
  id: 'day',
  title: 'Daily cook',
  city: 'Buxoro',
  companyName: 'Kitchen',
  companyId: 'k',
  salaryPeriod: 'day',
  salaryMin: 180000,
  currency: 'UZS',
  payoutFrequency: 'monthly',
);
final _shift = _daily.copyWith(
  id: 'shift',
  title: 'Shift cook',
  salaryPeriod: 'shift',
  payoutFrequency: 'daily',
);

class _Jobs extends Fake implements SearchRepository {
  bool hasDaily = true;
  final requests = <SearchFilters>[];
  final maps = <SearchFilters>[];
  List<Job> _match(SearchFilters f) =>
      f.isDaily ? [if (hasDaily) _daily] : [_shift];

  @override
  Future<List<Job>> search(SearchFilters filters, {LocalArea? area}) async {
    requests.add(filters);
    return _match(filters);
  }

  @override
  Future<({List<Job> jobs, int? nextOffset})> mapPage(
    SearchFilters filters,
    int offset, {
    int pageSize = 1000,
  }) async {
    maps.add(filters);
    return (jobs: _match(filters), nextOffset: null);
  }

  @override
  Future<int> count(SearchFilters filters) async => _match(filters).length;
}

void main() {
  late ProviderContainer scope;
  late _Jobs repo;
  late SearchController ctrl;

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    repo = _Jobs();
    scope = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        searchRepositoryProvider.overrideWithValue(repo),
      ],
    );
    addTearDown(scope.dispose);
    ctrl = scope.read(searchControllerProvider.notifier);
    await scope.read(searchControllerProvider.future);
  });

  Future<void> show(
    WidgetTester tester,
    Widget page, {
    String locale = 'en',
  }) async {
    tester.view.physicalSize = const Size(360, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final router = GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => page),
        GoRoute(path: Routes.search, builder: (_, _) => const SearchPage()),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: scope,
        child: MaterialApp.router(
          routerConfig: router,
          locale: Locale(locale),
          theme: AppTheme.light(),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump();
  }

  test(
    'a day quote is exclusive; changing rate clears only incompatible price criteria',
    () {
      const mixed = SearchFilters(salaryPeriods: {'month', 'day'});
      expect(mixed.salaryPeriods, {'day'});
      expect(mixed.activeCount, 1);
      expect(SearchQuery.from(mixed).filters, ['salary_period = "day"']);
      const regular = SearchFilters(
        city: 'Nukus',
        query: 'Chef',
        radiusKm: 5,
        sort: SearchSort.newest,
        jobTypes: {'temporary'},
        salaryMin: 5000000,
        salaryPeriods: {'shift'},
      );
      final daily = regular.withDailyPay(true);
      expect(daily.isDaily, isTrue);
      expect(daily.salaryPeriods, {'day'});
      expect(daily.salaryMin, isNull);
      expect(daily.city, regular.city);
      expect(daily.query, regular.query);
      expect(daily.sort, regular.sort);
      expect(daily.radiusKm, regular.radiusKm);
      expect(daily.jobTypes, regular.jobTypes);
      expect(daily.withDailyPay(false).salaryPeriods, isEmpty);
      expect(regular.withDailyPay(false), same(regular));
    },
  );

  testWidgets(
    'switching rates during typing sends one request, and keeps the daily filter when widening',
    (tester) async {
      await show(tester, const SearchPage());
      await tester.enterText(find.byType(TextField), 'Chef');
      await tester.pump();
      await tester.tap(find.text('Daily pay'));
      await tester.pumpAndSettle();
      expect(repo.requests.map((f) => f.query), ['', 'Chef']);
      expect(ctrl.filters.isDaily, isTrue);
      expect(tester.widget<JobCard>(find.byType(JobCard)).job.id, 'day');
      expect(find.textContaining('/day', findRichText: true), findsOneWidget);
      await ctrl.applyFilters(ctrl.filters.copyWith(city: 'Nukus'));
      await ctrl.clearFacets();
      await tester.pumpAndSettle();
      expect(ctrl.filters.isDaily, isTrue);
      expect(ctrl.filters.city, isNull);
      expect(ctrl.filters.query, 'Chef');
      await tester.tap(find.text('Jobs'));
      await tester.pumpAndSettle();
      expect(tester.widget<JobCard>(find.byType(JobCard)).job.id, 'shift');
      expect(find.textContaining('/shift', findRichText: true), findsOneWidget);
    },
  );

  testWidgets(
    'map and list share rate, keep the map mounted and label pins and cards',
    (tester) async {
      // Keep native map creation pending. Exercise the real Flutter header,
      // carousel, map inputs and controller without opening the SDK on Linux.
      final ready = Completer<void>();
      final messenger = tester.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(SystemChannels.platform_views, (
        call,
      ) async {
        if (call.method == 'create') await ready.future;
        return null;
      });
      addTearDown(
        () => messenger.setMockMethodCallHandler(
          SystemChannels.platform_views,
          null,
        ),
      );
      await show(tester, const ExplorePage());
      final map = find.byType(JzMapView);
      final original = tester.state(map);
      final cameraMoves = <double>[];
      JzMapView view() => tester.widget<JzMapView>(map);
      view().controller!.bind((_, zoom) => cameraMoves.add(zoom));
      Future<void> tap(Finder finder) async {
        await tester.tap(finder);
        for (var i = 0; i < 4; i++) {
          await tester.pump(const Duration(milliseconds: 170));
        }
      }

      expect(view().markers.single.label, endsWith('/shift'));
      await tap(find.text('Daily pay'));
      expect(repo.maps.last.isDaily, isTrue);
      expect(view().markers.single.label, endsWith('/day'));
      expect(tester.widget<MapJobCard>(find.byType(MapJobCard)).job.id, 'day');
      expect(find.textContaining('/day'), findsOneWidget);
      await tap(find.byIcon(Icons.format_list_bulleted_rounded));
      expect(tester.widget<JobCard>(find.byType(JobCard)).job.id, 'day');
      expect(find.textContaining('Rates are per day'), findsOneWidget);
      await tap(find.text('Jobs'));
      await tap(find.byIcon(Icons.map_outlined));
      expect(view().markers.single.label, endsWith('/shift'));
      expect(tester.state(map), same(original));
      expect(cameraMoves, isEmpty);
      await tester.pumpWidget(const SizedBox.shrink());
      ready.complete();
      await tester.pump();
    },
  );

  testWidgets('Uzbek daily empty state offers a direct return to other jobs', (
    tester,
  ) async {
    repo.hasDaily = false;
    await show(tester, const SearchPage(), locale: 'uz');
    await tester.tap(find.text('Kunlik ishlar'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Hozircha kunlik'), findsOneWidget);
    await tester.tap(find.widgetWithText(ActionChip, 'Vakansiyalar'));
    await tester.pumpAndSettle();
    expect(ctrl.filters.isDaily, isFalse);
  });

  testWidgets(
    'daily filter uses day-scale prices and cannot mix in regular periods',
    (tester) async {
      await show(tester, const FilterPage());
      await tester.tap(find.text('Daily pay'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.byType(RangeSlider));
      final slider = tester.widget<RangeSlider>(find.byType(RangeSlider));
      expect(slider.max, 1000000);
      expect(slider.divisions, 20);
      expect(find.text('Per shift'), findsNothing);
      expect(
        ctrl.filters.isDaily,
        isFalse,
        reason: 'a draft is local until applied',
      );
    },
  );

  testWidgets('saving and rerunning restores daily status, city and keywords', (
    tester,
  ) async {
    await ctrl.applyFilters(
      const SearchFilters(query: 'Chef', city: 'Nukus', salaryPeriods: {'day'}),
    );
    await show(tester, const SavedSearchesPage());
    await tester.tap(find.byType(FloatingActionButton));
    await tester.pumpAndSettle();
    expect(tester.widget<JobPayTabs>(find.byType(JobPayTabs)).daily, isTrue);
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    final saved = (await scope.read(
      savedSearchesControllerProvider.future,
    )).single;
    expect(saved.dailyPay, isTrue);
    await ctrl.reset();
    await tester.tap(find.text('Chef'));
    await tester.pumpAndSettle();
    expect(ctrl.filters.query, 'Chef');
    expect(ctrl.filters.city, 'Nukus');
    expect(ctrl.filters.isDaily, isTrue);
  });
}

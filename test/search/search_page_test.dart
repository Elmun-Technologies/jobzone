import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/widgets/job_card.dart';
import 'package:jobzone/features/search/application/recent_searches.dart';
import 'package:jobzone/features/search/application/search_controller.dart';
import 'package:jobzone/features/search/data/search_repository.dart';
import 'package:jobzone/features/search/domain/search_filters.dart';
import 'package:jobzone/features/search/presentation/filter_page.dart';
import 'package:jobzone/features/search/presentation/search_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Repository implements SearchRepository {
  final queries = <String>[];
  final counts = <Completer<int>>[];

  @override
  Future<List<Job>> search(SearchFilters filters, {LocalArea? area}) async {
    queries.add(filters.query);
    if (filters.city == 'Nukus' || filters.query == 'no match') return [];
    return const [
      Job(id: '1', title: 'Oʻqituvchi', companyId: 'x', companyName: 'Maktab'),
    ];
  }

  @override
  Future<({List<Job> jobs, int? nextOffset})> mapPage(
    SearchFilters filters,
    int offset, {
    int pageSize = 1000,
  }) => throw UnimplementedError();

  @override
  Future<int> count(SearchFilters filters) {
    final next = Completer<int>();
    counts.add(next);
    return next.future;
  }
}

void main() {
  late _Repository repo;
  late ProviderContainer container;

  setUp(() async {
    SharedPreferences.setMockInitialValues({
      CacheKeys.recentSearches: <String>['Chef', 'Driver'],
    });
    final prefs = await SharedPreferences.getInstance();
    repo = _Repository();
    container = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        searchRepositoryProvider.overrideWithValue(repo),
      ],
    );
  });
  tearDown(() => container.dispose());

  Future<void> showPage(
    WidgetTester tester, {
    String locale = 'en',
    double scale = 1,
    Widget page = const SearchPage(),
  }) async {
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: Locale(locale),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(scale)),
            child: child!,
          ),
          home: page,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('clear cancels pending typing and suggestions submit instantly', (
    tester,
  ) async {
    await showPage(tester);
    expect(find.text('Recent searches'), findsOneWidget);
    final input = find.byType(TextField);
    await tester.enterText(input, 'Old');
    await tester.pump();
    expect(find.byType(JobCard), findsNothing);
    await tester.tap(find.byTooltip('Clear'));
    await tester.pump(const Duration(milliseconds: 350));
    expect(repo.queries, ['']);
    await tester.enterText(input, 'Ўқ');
    await tester.pump();
    await tester.tap(find.widgetWithText(ActionChip, 'Oʻqituvchi'));
    await tester.pumpAndSettle();
    expect(repo.queries, ['', 'Oʻqituvchi']);
    expect(find.byType(JobCard), findsOneWidget);
    expect(container.read(recentSearchesProvider).first, 'Oʻqituvchi');
  });

  testWidgets(
    'IME submit records only submitted terms and history is editable',
    (tester) async {
      await showPage(tester);
      await tester.enterText(find.byType(TextField), 'Mak');
      await tester.pump(const Duration(milliseconds: 240));
      await tester.pump();
      expect(find.widgetWithText(ActionChip, 'Maktab'), findsOneWidget);
      expect(container.read(recentSearchesProvider), ['Chef', 'Driver']);
      await tester.enterText(find.byType(TextField), ' Maktab ');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      expect(repo.queries, ['', 'Mak', 'Maktab']);
      await tester.tap(find.byTooltip('Clear'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Remove “Maktab” from history'));
      await tester.pumpAndSettle();
      expect(container.read(recentSearchesProvider), ['Chef', 'Driver']);
      await tester.tap(find.text('Clear history'));
      await tester.pumpAndSettle();
      expect(find.text('Recent searches'), findsNothing);
      expect(container.read(recentSearchesProvider), isEmpty);
    },
  );

  testWidgets(
    'a city-only saved search shows filtered results and separate recovery actions',
    (tester) async {
      final ctrl = container.read(searchControllerProvider.notifier);
      await ctrl.applyFilters(const SearchFilters(city: 'Nukus'));
      await showPage(tester);
      expect(find.text('Recent searches'), findsNothing);
      expect(find.text('Clear filters'), findsOneWidget);
      expect(find.text('Clear search'), findsNothing);
      await tester.enterText(find.byType(TextField), 'no match');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Clear filters'));
      await tester.pumpAndSettle();
      expect(ctrl.filters.query, 'no match');
      expect(ctrl.filters.city, isNull);
      await tester.tap(find.text('Clear search'));
      await tester.pumpAndSettle();
      expect(ctrl.filters.query, isEmpty);
      expect(find.text('Recent searches'), findsOneWidget);
      expect(find.byType(JobCard), findsOneWidget);
    },
  );

  testWidgets(
    'the latest filter count wins and failed previews leave Apply usable',
    (tester) async {
      final ctrl = container.read(searchControllerProvider.notifier);
      await ctrl.applyFilters(const SearchFilters(city: 'Nukus'));
      await showPage(tester, page: const FilterPage());
      await tester.pump(const Duration(milliseconds: 300));
      expect(repo.counts, hasLength(1));
      Future<void> resetDraft() async {
        await tester.tap(find.text('Reset'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));
      }

      await resetDraft();
      repo.counts.last.complete(25);
      await tester.pumpAndSettle();
      repo.counts.first.complete(1);
      await tester.pumpAndSettle();
      expect(find.text('25 jobs'), findsOneWidget);
      await resetDraft();
      repo.counts.last.completeError(Exception('offline'));
      await tester.pumpAndSettle();
      expect(find.text('Apply'), findsOneWidget);
      expect(repo.counts, hasLength(3));
    },
  );

  testWidgets('history and suggestions fit a narrow screen with larger text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    container
        .read(recentSearchesProvider.notifier)
        .add('Директор по развитию сети магазинов');
    await showPage(tester, locale: 'ru', scale: 1.5);
    expect(find.text('Недавние запросы'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}

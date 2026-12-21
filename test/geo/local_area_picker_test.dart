import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/geo/application/local_area_controller.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/geo/presentation/local_area_picker.dart';
import 'package:jobzone/features/permissions/data/permission_service.dart';
import 'package:jobzone/features/permissions/presentation/location_access_page.dart';
import 'package:jobzone/features/permissions/presentation/manual_location_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Denied extends PermissionService {
  int prompted = 0;

  @override
  Future<({double lat, double lng})?> approximatePosition({
    required bool requestPermission,
  }) async {
    if (requestPermission) prompted++;
    return null;
  }
}

void main() {
  late ProviderContainer c;
  late _Denied permissions;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    permissions = _Denied();
    c = ProviderContainer(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        permissionServiceProvider.overrideWithValue(permissions),
      ],
    );
    addTearDown(c.dispose);
  });

  for (final lang in ['uz', 'ru', 'en']) {
    testWidgets('narrow picker in $lang supports district and nationwide', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(320, 610);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            locale: Locale(lang),
            theme: AppTheme.light(),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: const Scaffold(
              body: Row(
                children: [
                  SizedBox(width: 90),
                  Expanded(child: LocalAreaPicker()),
                  SizedBox(width: 90),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final picker = find.byType(LocalAreaPicker);
      final l = AppLocalizations.of(tester.element(picker));
      expect(find.text(l.geoNationwide), findsOneWidget);
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      await tester.tap(picker);
      await tester.pumpAndSettle();
      expect(permissions.prompted, 0);
      await tester.tap(find.text(l.geoAutomatic));
      await tester.pumpAndSettle();
      expect(permissions.prompted, 1);
      expect(find.text(l.geoUnavailable), findsOneWidget);
      await tester.ensureVisible(find.text(l.geoTashkentCity));
      await tester.tap(find.text(l.geoTashkentCity));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Chilonzor'));
      await tester.pumpAndSettle();
      expect(
        c.read(localAreaProvider),
        const LocalArea(region: 'Toshkent shahri', district: 'Chilonzor'),
      );
      expect(find.text('Chilonzor'), findsOneWidget);
      await tester.tap(picker);
      await tester.pumpAndSettle();
      await tester.tap(find.text(l.geoNationwide));
      await tester.pumpAndSettle();
      expect(c.read(localAreaProvider), isNull);
      expect(
        c.read(localAreaControllerProvider).mode,
        LocalAreaMode.nationwide,
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets(
    'onboarding remains usable after denial and can search by district',
    (tester) async {
      final router = GoRouter(
        initialLocation: Routes.permLocation,
        routes: [
          GoRoute(
            path: Routes.permLocation,
            builder: (_, _) => const LocationAccessPage(),
          ),
          GoRoute(
            path: Routes.permLocationManual,
            builder: (_, _) => const ManualLocationPage(),
          ),
          GoRoute(
            path: Routes.permNotifications,
            builder: (_, _) => const Text('done'),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp.router(
            routerConfig: router,
            locale: const Locale('en'),
            theme: AppTheme.light(),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final l = AppLocalizations.of(
        tester.element(find.byType(LocationAccessPage)),
      );
      await tester.tap(find.text(l.allowLocationAccess));
      await tester.pumpAndSettle();
      expect(permissions.prompted, 1);
      expect(find.text(l.geoUnavailable), findsOneWidget);
      await tester.tap(find.text(l.enterManually));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Чилонзор');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Chilonzor'));
      await tester.pumpAndSettle();
      expect(find.text('done'), findsOneWidget);
      expect(c.read(localAreaProvider)?.district, 'Chilonzor');
      expect(permissions.prompted, 1);
    },
  );
}

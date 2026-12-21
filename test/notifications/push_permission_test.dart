import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/notifications/application/push_providers.dart';
import 'package:jobzone/features/notifications/data/fcm_push_service.dart';
import 'package:jobzone/features/notifications/data/noop_push_service.dart';
import 'package:jobzone/features/notifications/presentation/notification_settings_page.dart';
import 'package:jobzone/features/permissions/presentation/notification_access_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Settings extends Fake implements NotificationSettings {
  _Settings(this.authorizationStatus);

  @override
  final AuthorizationStatus authorizationStatus;
}

class _Messaging extends Fake implements FirebaseMessaging {
  int prompts = 0;
  int tokens = 0;
  AuthorizationStatus status = AuthorizationStatus.notDetermined;

  @override
  Future<NotificationSettings> getNotificationSettings() async =>
      _Settings(status);

  @override
  Future<NotificationSettings> requestPermission({
    bool alert = true,
    bool announcement = false,
    bool badge = true,
    bool carPlay = false,
    bool criticalAlert = false,
    bool provisional = false,
    bool sound = true,
    bool providesAppNotificationSettings = false,
  }) async {
    prompts++;
    return _Settings(status);
  }

  @override
  Future<void> setForegroundNotificationPresentationOptions({
    bool alert = false,
    bool badge = false,
    bool sound = false,
  }) async {}

  @override
  Future<String?> getToken({
    String? vapidKey,
    String? serviceWorkerScriptPath,
  }) async {
    tokens++;
    throw StateError('No network in tests');
  }
}

class _Push extends NoopPushService {
  int requests = 0;

  @override
  Future<void> requestPermission() async {
    requests++;
  }
}

void main() {
  test(
    'sign-in never prompts or obtains a token without OS authorization',
    () async {
      final mock = _Messaging();
      final c = ProviderContainer(
        overrides: [
          currentUserIdProvider.overrideWithValue('a'),
          pushServiceProvider.overrideWith((ref) {
            final service = FcmPushService(ref, 'a', messaging: mock);
            ref.onDispose(service.dispose);
            return service;
          }),
        ],
      );
      addTearDown(c.dispose);
      final service = c.read(pushServiceProvider);
      await service.initialize();
      mock.status = AuthorizationStatus.denied;
      await service.initialize();
      expect(mock.prompts, 0);
      expect(mock.tokens, 0);
      await service.requestPermission();
      expect(mock.prompts, 1);
      expect(mock.tokens, 0);
      mock.status = AuthorizationStatus.authorized;
      await service.initialize();
      expect(mock.prompts, 1);
      expect(mock.tokens, 1);
      mock.status = AuthorizationStatus.provisional;
      await service.requestPermission();
      await Future<void>.delayed(Duration.zero);
      expect(mock.tokens, 2);
    },
  );

  testWidgets('settings asks only when switching push on', (tester) async {
    tester.view.physicalSize = const Size(390, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final push = _Push();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [pushServiceProvider.overrideWithValue(push)],
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: const NotificationSettingsPage(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final switches = find.byType(Switch);
    expect(push.requests, 0);
    await tester.tap(switches.at(4)); // email
    await tester.pumpAndSettle();
    await tester.tap(switches.first); // turn push off
    await tester.pumpAndSettle();
    expect(push.requests, 0);
    await tester.tap(switches.first);
    await tester.pumpAndSettle();
    expect(push.requests, 1);
  });

  for (final allow in [false, true]) {
    testWidgets('onboarding allow=$allow asks only on Allow', (tester) async {
      final push = _Push();
      SharedPreferences.setMockInitialValues({});
      final prefs = await SharedPreferences.getInstance();
      final router = GoRouter(
        initialLocation: Routes.permNotifications,
        routes: [
          GoRoute(
            path: Routes.permNotifications,
            builder: (_, _) => const NotificationAccessPage(),
          ),
          GoRoute(path: Routes.home, builder: (_, _) => const Text('done')),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            pushServiceProvider.overrideWithValue(push),
            sharedPreferencesProvider.overrideWithValue(prefs),
          ],
          child: MaterialApp.router(
            routerConfig: router,
            theme: AppTheme.light(),
            locale: const Locale('en'),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final l = AppLocalizations.of(
        tester.element(find.byType(NotificationAccessPage)),
      );
      expect(push.requests, 0);
      await tester.tap(find.text(allow ? l.allowNotification : l.maybeLater));
      await tester.pumpAndSettle();
      expect(push.requests, allow ? 1 : 0);
      expect(find.text('done'), findsOneWidget);
    });
  }
}

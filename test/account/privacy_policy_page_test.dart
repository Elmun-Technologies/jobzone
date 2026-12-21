import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/config/env.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/account/presentation/privacy_policy_page.dart';
import 'package:jobzone/features/profile/data/cv_repository.dart';
import 'package:jobzone/features/profile/data/profile_repository.dart';
import 'package:jobzone/features/profile/domain/user_profile.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:jobzone/shared/enums/enums.dart';

class _PrivacyStore implements CvRepository {
  _PrivacyStore({
    this.sharing = false,
    this.openToWork = false,
    this.role = UserRole.jobSeeker,
  });

  bool openToWork;
  final UserRole role;
  bool sharing;
  final writes = <bool>[];
  Completer<void>? pending;
  bool failLoad = false;

  Future<UserProfile> load() async {
    if (failLoad) throw StateError('profile unavailable');
    return UserProfile(
      role: role,
      isOpenToWork: openToWork,
      shareCommuteArea: sharing,
    );
  }

  @override
  Future<void> setOpenToWork(bool value) async {
    openToWork = value;
  }

  @override
  Future<void> setShareCommuteArea(bool value) async {
    writes.add(value);
    await pending?.future;
    sharing = value;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<AppLocalizations> _show(
  WidgetTester tester,
  _PrivacyStore store, {
  String locale = 'en',
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(320, 640);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      retry: (_, _) => null,
      overrides: [
        currentProfileProvider.overrideWith((_) => store.load()),
        cvRepositoryProvider.overrideWithValue(store),
      ],
      child: MaterialApp(
        theme: AppTheme.light(),
        locale: Locale(locale),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: const PrivacyPolicyPage(),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return AppLocalizations.of(tester.element(find.byType(PrivacyPolicyPage)));
}

SwitchListTile _toggle(WidgetTester tester) =>
    tester.widget<SwitchListTile>(find.byType(SwitchListTile));

Future<void> _tapToggle(WidgetTester tester) async {
  final toggle = find.byType(Switch);
  await tester.ensureVisible(toggle);
  await tester.tap(toggle);
  await tester.pumpAndSettle();
}

void main() {
  for (final locale in ['uz', 'en', 'ru']) {
    testWidgets('320px $locale: localized consent and both full legal links', (
      tester,
    ) async {
      const channel = MethodChannel('plugins.flutter.io/url_launcher');
      final messenger = tester.binding.defaultBinaryMessenger;
      final launches = <String>[];
      messenger.setMockMethodCallHandler(channel, (call) async {
        if (call.method != 'launch') return false;
        launches.add(call.arguments['url'] as String);
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));

      final store = _PrivacyStore();
      final l = await _show(tester, store, locale: locale);
      expect(l.localeName, locale);
      expect(find.widgetWithText(JzTopBar, l.privacyPolicy), findsOneWidget);
      expect(find.text(l.shareCommuteArea), findsOneWidget);
      expect(find.text(l.shareCommuteHelp), findsOneWidget);
      expect(_toggle(tester).value, isFalse);

      for (final label in [l.termsReadFull, l.privacyReadFull]) {
        await tester.scrollUntilVisible(find.text(label), 200);
        await tester.tap(find.text(label));
        await tester.pumpAndSettle();
      }
      expect(launches, [
        '${Env.webBaseUrl}/$locale/terms',
        '${Env.webBaseUrl}/$locale/privacy',
      ]);
      await tester.scrollUntilVisible(find.text(l.privacyTermsBody), 200);
      expect(store.writes, isEmpty);
      expect(tester.takeException(), isNull);
    });
  }

  for (final openToWork in [false, true]) {
    testWidgets('area opt-in is independent of open-to-work=$openToWork', (
      tester,
    ) async {
      final store = _PrivacyStore(openToWork: openToWork, sharing: !openToWork);
      await _show(tester, store);
      expect(_toggle(tester).value, !openToWork);
      await _tapToggle(tester);
      expect(_toggle(tester).value, openToWork);
      await _tapToggle(tester);
      expect(_toggle(tester).value, !openToWork);
      expect(store.writes, [openToWork, !openToWork]);
      expect((await store.load()).isOpenToWork, openToWork);
    });
  }

  for (final initial in [false, true]) {
    testWidgets(
      'failed save keeps the previous choice ($initial) and allows a retry',
      (tester) async {
        final store = _PrivacyStore(sharing: initial)
          ..pending = Completer<void>();
        final l = await _show(tester, store);
        await _tapToggle(tester);
        expect(_toggle(tester).onChanged, isNull);
        expect(store.writes, [!initial]);
        store.pending!.completeError(StateError('save failed'));
        await tester.pumpAndSettle();
        expect(find.text(l.errUnknown), findsOneWidget);
        expect(_toggle(tester).value, initial);
        expect(_toggle(tester).onChanged, isNotNull);
        expect(store.sharing, initial);

        store.pending = null;
        await _tapToggle(tester);
        expect(_toggle(tester).value, !initial);
        expect(store.writes, [!initial, !initial]);
      },
    );
  }

  testWidgets('employer sees the policy without a seeker sharing control', (
    tester,
  ) async {
    final store = _PrivacyStore(role: UserRole.employer, sharing: true);
    final l = await _show(tester, store);
    expect(find.byType(SwitchListTile), findsNothing);
    expect(find.text(l.shareCommuteArea), findsNothing);
    expect(find.text(l.shareCommuteHelp), findsNothing);
    expect(find.text(l.privacyCancelBody), findsOneWidget);
    await tester.scrollUntilVisible(find.text(l.privacyReadFull), 200);
    expect(store.writes, isEmpty);
  });

  testWidgets(
    'profile load failure shows retry instead of unverified consent',
    (tester) async {
      final store = _PrivacyStore(sharing: true)..failLoad = true;
      final l = await _show(tester, store);
      expect(find.byType(SwitchListTile), findsNothing);
      store.failLoad = false;
      await tester.tap(find.text(l.retry));
      await tester.pumpAndSettle();
      expect(_toggle(tester).value, isTrue);
      expect(store.writes, isEmpty);
    },
  );
}

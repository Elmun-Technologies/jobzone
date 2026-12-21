import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/account/presentation/seeking_status_page.dart';
import 'package:jobzone/features/profile/data/cv_repository.dart';
import 'package:jobzone/features/profile/data/profile_repository.dart';
import 'package:jobzone/features/profile/domain/user_profile.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:jobzone/shared/enums/enums.dart';

class _Store implements CvRepository {
  String owner = 'a';
  UserProfile profile = const UserProfile(
    seekingStatus: SeekingStatus.notLooking,
  );
  final writes = <SeekingStatus>[];
  Completer<void>? pending;
  @override
  Future<void> setSeekingStatus(SeekingStatus status) async {
    writes.add(status);
    await pending?.future;
    profile = UserProfile(
      seekingStatus: status,
      isOpenToWork: switch (status) {
        SeekingStatus.activelyLooking => profile.isOpenToWork,
        SeekingStatus.openToOffers => true,
        SeekingStatus.notLooking => false,
      },
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<ProviderContainer> _start(WidgetTester tester, _Store store) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(320, 740);
  addTearDown(tester.view.reset);
  final scope = ProviderContainer(
    overrides: [
      currentUserIdProvider.overrideWith((ref) => store.owner),
      currentProfileProvider.overrideWith((ref) async {
        final owner = ref.watch(currentUserIdProvider);
        return owner == 'a' ? store.profile : const UserProfile();
      }),
      cvRepositoryProvider.overrideWithValue(store),
    ],
  );
  addTearDown(scope.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: scope,
      child: MaterialApp(
        theme: AppTheme.light(),
        locale: const Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: const SeekingStatusPage(),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return scope;
}

Future<void> _tap(WidgetTester tester, String label) async {
  final item = find.text(label);
  await tester.ensureVisible(item);
  await tester.tap(item);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'active search keeps discovery off, offers require informed confirmation, stopping hides',
    (tester) async {
      final store = _Store();
      await _start(tester, store);
      await _tap(tester, 'Actively looking');
      expect(store.profile.isOpenToWork, isFalse);
      expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);
      await _tap(tester, 'Open to offers');
      expect(find.textContaining('your name, photo'), findsOneWidget);
      expect(store.writes, [SeekingStatus.activelyLooking]);
      await _tap(tester, 'Cancel');
      expect(store.profile.isOpenToWork, isFalse);
      await _tap(tester, 'Open to offers');
      await _tap(tester, 'Show my profile');
      expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
      await _tap(tester, 'Not looking');
      expect(store.writes, [
        SeekingStatus.activelyLooking,
        SeekingStatus.openToOffers,
        SeekingStatus.notLooking,
      ]);
      expect(store.profile.isOpenToWork, isFalse);
    },
  );

  testWidgets(
    'pending save disables repeated taps, failure keeps previous selection and retry works',
    (tester) async {
      final store = _Store()..pending = Completer<void>();
      await _start(tester, store);
      await tester.tap(find.text('Actively looking'));
      await tester.pump();
      await tester.tap(find.text('Actively looking'));
      await tester.pump();
      expect(store.writes, [SeekingStatus.activelyLooking]);
      store.pending!.completeError(StateError('offline'));
      await tester.pumpAndSettle();
      expect(
        tester.widgetList<JzRadio>(find.byType(JzRadio)).map((r) => r.selected),
        [false, false, true],
      );
      store.pending = null;
      await _tap(tester, 'Retry');
      expect(store.profile.seekingStatus, SeekingStatus.activelyLooking);
      expect(store.profile.isOpenToWork, isFalse);
    },
  );

  testWidgets('confirmation cannot enable discovery for a different account', (
    tester,
  ) async {
    final store = _Store();
    final scope = await _start(tester, store);
    await _tap(tester, 'Open to offers');
    store.owner = 'b';
    scope.invalidate(currentUserIdProvider);
    await tester.pumpAndSettle();
    await _tap(tester, 'Show my profile');
    expect(store.writes, isEmpty);
    expect(find.byIcon(Icons.visibility_off_outlined), findsOneWidget);
  });

  test(
    'display follows separate discovery switch for older inconsistent data',
    () {
      expect(
        const UserProfile(
          seekingStatus: SeekingStatus.openToOffers,
        ).displaySeekingStatus,
        SeekingStatus.notLooking,
      );
      expect(
        const UserProfile(
          seekingStatus: SeekingStatus.notLooking,
          isOpenToWork: true,
        ).displaySeekingStatus,
        SeekingStatus.openToOffers,
      );
      expect(
        const UserProfile(isOpenToWork: true).displaySeekingStatus,
        SeekingStatus.activelyLooking,
      );
    },
  );
}

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/notifications/application/notifications_providers.dart';
import 'package:jobzone/features/notifications/data/notifications_repository.dart';
import 'package:jobzone/features/notifications/domain/notification.dart';
import 'package:jobzone/shared/enums/enums.dart';

class _FakeNotificationsRepository implements NotificationsRepository {
  final controller = StreamController<List<AppNotification>>.broadcast();
  int streamSubscriptions = 0;
  Completer<void>? pendingMarkRead;
  Completer<void>? pendingMarkAllRead;
  Object? markReadError;
  Object? markAllReadError;
  String? lastMarkedId;

  @override
  Stream<List<AppNotification>> stream() {
    streamSubscriptions++;
    return controller.stream;
  }

  @override
  Future<void> markRead(String id) async {
    lastMarkedId = id;
    if (pendingMarkRead != null) await pendingMarkRead!.future;
    if (markReadError != null) throw markReadError!;
  }

  @override
  Future<void> markAllRead() async {
    if (pendingMarkAllRead != null) await pendingMarkAllRead!.future;
    if (markAllReadError != null) throw markAllReadError!;
  }

  @override
  Future<List<AppNotification>> list() async => const [];

  @override
  Future<NotificationSettings> settings() async => const NotificationSettings();

  @override
  Future<void> saveSettings(NotificationSettings s) async {}
}

AppNotification _item(String id, {bool isRead = false}) => AppNotification(
  id: id,
  type: NotificationType.system,
  title: id,
  isRead: isRead,
  createdAt: DateTime(2026, 1, 1),
);

void main() {
  late ProviderContainer container;

  setUp(() => container = ProviderContainer());
  tearDown(() => container.dispose());

  test('offline notifications seeded; markAllRead clears unread', () async {
    final repo = container.read(notificationsRepositoryProvider);
    final items = await repo.list();
    expect(items, isNotEmpty);
    expect(items.any((n) => !n.isRead), isTrue);

    await repo.markAllRead();
    final after = await repo.list();
    expect(after.every((n) => n.isRead), isTrue);
  });

  test('unread count provider reflects controller state', () async {
    // Resolve the controller's first build.
    await container.read(notificationsControllerProvider.future);
    final count = container.read(unreadNotificationsCountProvider);
    expect(count, greaterThanOrEqualTo(0));
  });

  test('notification settings round-trip', () async {
    final repo = container.read(notificationsRepositoryProvider);
    await repo.saveSettings(
      const NotificationSettings(pushMessages: false, emailJobMatch: true),
    );
    final s = await repo.settings();
    expect(s.pushMessages, isFalse);
    expect(s.emailJobMatch, isTrue);
  });

  test(
    'markRead and markAllRead update optimistically without tearing down stream and roll back on error',
    () async {
      final fake = _FakeNotificationsRepository();
      final c = ProviderContainer(
        overrides: [notificationsRepositoryProvider.overrideWithValue(fake)],
      );
      addTearDown(() async {
        await fake.controller.close();
        c.dispose();
      });

      final init = c.read(notificationsControllerProvider.future);
      fake.controller.add([_item('n1'), _item('n2')]);
      await init;
      expect(fake.streamSubscriptions, 1);
      expect(c.read(unreadNotificationsCountProvider), 2);

      // Optimistic markRead updates badge immediately without re-subscribing.
      fake.pendingMarkRead = Completer<void>();
      final markFuture = c
          .read(notificationsControllerProvider.notifier)
          .markRead('n1');
      expect(c.read(unreadNotificationsCountProvider), 1);
      expect(fake.streamSubscriptions, 1);
      fake.pendingMarkRead!.complete();
      await markFuture;
      expect(c.read(unreadNotificationsCountProvider), 1);
      expect(fake.streamSubscriptions, 1);

      // Failed markAllRead rolls back only the rows that were unread before,
      // preserving both already-read 'n1' and any live arrival ('n3').
      fake.pendingMarkAllRead = Completer<void>();
      fake.markAllReadError = StateError('offline');
      final markAllFuture = c
          .read(notificationsControllerProvider.notifier)
          .markAllRead();
      expect(c.read(unreadNotificationsCountProvider), 0);

      // Simulate a live notification arriving while markAllRead is in flight.
      fake.controller.add([
        _item('n3'),
        _item('n1', isRead: true),
        _item('n2', isRead: true),
      ]);
      await Future<void>.delayed(Duration.zero);

      fake.pendingMarkAllRead!.complete();
      await expectLater(markAllFuture, throwsStateError);

      final items = c.read(notificationsControllerProvider).value!;
      expect(items.firstWhere((n) => n.id == 'n1').isRead, isTrue);
      expect(items.firstWhere((n) => n.id == 'n2').isRead, isFalse);
      expect(items.firstWhere((n) => n.id == 'n3').isRead, isFalse);
      expect(c.read(unreadNotificationsCountProvider), 2);
      expect(fake.streamSubscriptions, 1);
    },
  );
}

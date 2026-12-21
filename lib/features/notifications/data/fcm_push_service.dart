import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/router/routes.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../shared/enums/enums.dart';
import '../../../shared/providers/app_flags.dart';
import '../domain/push_service.dart';

/// Channel id referenced by `com.google.firebase.messaging.default_notification_channel_id`
/// in AndroidManifest.xml. Both must stay in sync — the manifest meta-data
/// tells Firebase which channel to route notification-only payloads into, and
/// the channel MUST exist on the device before the first push or Android
/// silently drops the notification.
const String _fcmChannelId = 'default_high_importance';

/// FCM implementation of [PushService] (Phase 8).
///
/// Bound by `pushServiceProvider` only when Firebase initialized successfully
/// (`firebaseReady`), so its `firebase_messaging` calls never run without native
/// config. To go live the host app must add the Firebase project files — see
/// `docs/phase-8-realtime-and-push.md`. The server side (devices table +
/// push-dispatch / notify-dispatch fan-out) is already in place.
class FcmPushService implements PushService {
  FcmPushService(this._ref, this._owner, {FirebaseMessaging? messaging})
    : _providedMessaging = messaging;

  final FirebaseMessaging? _providedMessaging;
  FirebaseMessaging get _messaging =>
      _providedMessaging ?? FirebaseMessaging.instance;

  final Ref _ref;
  final String _owner;
  final _subscriptions = <StreamSubscription<dynamic>>[];
  bool _asking = false;
  bool _initializing = false;
  bool _stopped = false;
  bool get _active =>
      !_stopped && _ref.mounted && _ref.read(currentUserIdProvider) == _owner;

  String? _token;
  final _controller = StreamController<PushMessage>.broadcast();
  final _deepLinkController = StreamController<String>.broadcast();

  void dispose() {
    _stopped = true;
    _token = null;
    for (final subscription in _subscriptions) {
      unawaited(subscription.cancel());
    }
    unawaited(_controller.close());
    unawaited(_deepLinkController.close());
  }

  static bool _allowed(NotificationSettings settings) =>
      settings.authorizationStatus == AuthorizationStatus.authorized ||
      settings.authorizationStatus == AuthorizationStatus.provisional;

  @override
  Future<void> requestPermission() async {
    if (!_active || _asking) return;
    _asking = true;
    try {
      if (_allowed(await _messaging.requestPermission())) {
        // Network registration must not block the end of onboarding.
        unawaited(_register());
      }
    } catch (_) {
      // Unsupported platform or unavailable native service.
    } finally {
      _asking = false;
    }
  }

  @override
  Future<void> initialize() async {
    if (!_active || _asking || _initializing) return;
    try {
      if (_allowed(await _messaging.getNotificationSettings())) {
        await _register();
      }
    } catch (_) {
      // Never fall back to a permission request from a passive auth event.
    }
  }

  Future<void> _register() async {
    if (!_active || _initializing) return;
    _initializing = true;
    try {
      final messaging = _messaging;
      await _ensureAndroidChannel();
      await messaging.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );
      if (!_active) return;
      final token = await messaging.getToken();
      if (!_active) return;
      _token = token;

      // Auth can emit multiple signedIn events for the same session.
      if (_subscriptions.isEmpty) {
        _subscriptions.add(
          FirebaseMessaging.onMessage.listen((message) {
            if (!_active) return;
            _controller.add(
              PushMessage(
                title: message.notification?.title,
                body: message.notification?.body,
                data: message.data,
              ),
            );
          }),
        );
        _subscriptions.add(FirebaseMessaging.onMessageOpenedApp.listen(_onTap));
        _subscriptions.add(
          messaging.onTokenRefresh.listen((token) {
            if (!_active) return;
            _token = token;
            unawaited(registerDevice().catchError((Object _) {}));
          }),
        );
        final initial = await messaging.getInitialMessage();
        if (initial != null) _onTap(initial);
      }

      await registerDevice();
    } catch (_) {
      // Push is optional and may be unavailable on this device or network.
    } finally {
      _initializing = false;
    }
  }

  void _onTap(RemoteMessage message) {
    if (!_active) return;
    final path = _routeFor(message.data);
    if (path != null) _deepLinkController.add(path);
  }

  /// Registers the high-importance Android notification channel that the
  /// manifest's `default_notification_channel_id` meta-data points at.
  /// Idempotent — Android quietly merges duplicate `createNotificationChannel`
  /// calls. iOS handles channels differently (via UNNotificationCategory,
  /// which we skip) so this is a no-op there.
  Future<void> _ensureAndroidChannel() async {
    if (kIsWeb || !Platform.isAndroid) return;
    const channel = AndroidNotificationChannel(
      _fcmChannelId,
      'Yolla notifications',
      description:
          'Job matches, application updates, and messages from employers.',
      importance: Importance.high,
    );
    final plugin = FlutterLocalNotificationsPlugin()
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >();
    await plugin?.createNotificationChannel(channel);
  }

  /// Maps a notification data payload to a go_router path, or null when the
  /// notification has no associated screen (e.g. generic system alerts).
  String? _routeFor(Map<String, dynamic> data) {
    final type = data['type'] as String?;
    switch (type) {
      case 'message':
        final cid = data['conversation_id'] as String?;
        return cid != null ? Routes.chatDetail(cid) : null;
      case 'application_update':
        final aid = data['application_id'] as String?;
        if (aid == null) return null;
        final isEmployer =
            _ref.read(appFlagsProvider).role == UserRole.employer;
        return isEmployer
            ? Routes.employerApplicant(aid)
            : Routes.applicationStatus(aid);
      case 'new_applicant':
        // Straight to the person who applied; the vacancy's list if the
        // payload is missing the application.
        final aid = data['application_id'] as String?;
        if (aid != null && aid.isNotEmpty) return Routes.employerApplicant(aid);
        final jid = data['job_id'] as String?;
        return jid != null && jid.isNotEmpty
            ? Routes.employerJobApplicants(jid)
            : Routes.employerApplicants;
      case 'job_match':
        final jid = data['job_id'] as String?;
        return jid != null && jid.isNotEmpty ? Routes.jobDetails(jid) : null;
      default:
        return null;
    }
  }

  @override
  Future<String?> token() async => _token;

  @override
  Stream<PushMessage> get messages => _controller.stream;

  @override
  Stream<String> get deepLinks => _deepLinkController.stream;

  @override
  Future<void> registerDevice() async {
    final token = _token;
    if (!_active || token == null || token.trim().isEmpty) return;
    // Token rotation may occur after OS permission was revoked.
    if (!_allowed(await _messaging.getNotificationSettings()) ||
        !_active ||
        token != _token) {
      return;
    }
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid != _owner) return;
    // Atomically bind (or re-bind on shared devices) this FCM token to the
    // signed-in profile via SECURITY DEFINER RPC (migration 0097).
    await client.rpc(
      'register_my_device',
      params: {'p_fcm_token': token, 'p_platform': 'mobile'},
    );
  }

  @override
  Future<void> unregister() async {
    if (!_active) return;
    _stopped = true;
    final token = _token;
    _token = null;
    if (token == null || token.trim().isEmpty) return;
    final client = _ref.read(supabaseClientProvider);
    if (client.auth.currentUser?.id != _owner) return;
    // Invalidate the device token independently of backend availability.
    await Future.wait([
      client.rpc<void>('unregister_my_device', params: {'p_fcm_token': token}),
      _messaging.deleteToken(),
    ]);
  }
}

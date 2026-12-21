import 'dart:ui' show AppLifecycleState;

/// Start a new visit only after the app actually went into the background.
/// A notification shade, an incoming call or a permissions prompt alone
/// should not shuffle what the person is reading.
class FeedResume {
  static const inactivity = Duration(minutes: 30);
  DateTime? _backgroundedAt;

  bool shouldRefresh(AppLifecycleState state, DateTime now) {
    switch (state) {
      case AppLifecycleState.hidden:
      case AppLifecycleState.paused:
        _backgroundedAt ??= now;
      case AppLifecycleState.resumed:
        final left = _backgroundedAt;
        _backgroundedAt = null;
        return left != null && now.difference(left) >= inactivity;
      case AppLifecycleState.inactive:
      case AppLifecycleState.detached:
        break;
    }
    return false;
  }
}

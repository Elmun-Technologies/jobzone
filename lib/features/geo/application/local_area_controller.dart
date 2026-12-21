import 'dart:async';
import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/storage/local_cache.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../commute/application/home_point_controller.dart';
import '../../commute/domain/home_point.dart';
import '../../permissions/data/permission_service.dart';
import '../../profile/data/profile_repository.dart';
import '../domain/local_area.dart';

enum LocalAreaMode { automatic, manual, nationwide }

class LocalAreaSelection {
  const LocalAreaSelection(this.mode, [this.area]);

  final LocalAreaMode mode;
  final LocalArea? area;
}

/// A single foreground observer for the whole app. No background tracking,
/// timers, permission requests, or separate GPS calls for each visible picker.
final localAreaLifecycleProvider = Provider<void>((ref) {
  ref.watch(localAreaControllerProvider.notifier);
  final listener = AppLifecycleListener(
    onResume: () {
      unawaited(ref.read(localAreaControllerProvider.notifier).refresh());
    },
  );
  ref.onDispose(listener.dispose);
});

final localAreaControllerProvider =
    NotifierProvider<LocalAreaController, LocalAreaSelection>(
      LocalAreaController.new,
    );

/// Falling back to an existing home or profile does not make it a manual
/// override. The next successful reading will still follow the user.
final localAreaProvider = Provider<LocalArea?>((ref) {
  final selection = ref.watch(localAreaControllerProvider);
  if (selection.mode != LocalAreaMode.automatic || selection.area != null) {
    return selection.area;
  }
  if (ref.watch(currentUserIdProvider) == null) return null;
  final home = ref.watch(homePointProvider);
  if (home != null) {
    final area = ref.watch(_homeAreaProvider(home)).asData?.value;
    if (area != null) return area;
  }
  return areaFromName(ref.watch(currentProfileProvider).asData?.value?.city);
});

final _homeAreaProvider = FutureProvider.autoDispose
    .family<LocalArea?, HomePoint>(
      (_, home) => locateArea(
        (home.lat * 100).round() / 100,
        (home.lng * 100).round() / 100,
      ),
    );

class LocalAreaController extends Notifier<LocalAreaSelection> {
  static const _automatic = LocalAreaSelection(LocalAreaMode.automatic);
  static const _nationwide = LocalAreaSelection(LocalAreaMode.nationwide);

  late String _key;
  int _revision = 0;
  Future<bool>? _pending;

  @override
  LocalAreaSelection build() {
    final uid = ref.watch(currentUserIdProvider);
    _key = '${CacheKeys.localArea}.${uid ?? 'guest'}';
    _pending = null;
    final revision = ++_revision;
    try {
      final raw = ref.read(sharedPreferencesProvider).getString(_key);
      if (raw == 'all') return _nationwide;
      if (raw != null) {
        final area = LocalArea.fromJson(jsonDecode(raw));
        if (area != null) {
          return LocalAreaSelection(
            LocalAreaMode.manual,
            LocalArea(region: area.region, district: area.district),
          );
        }
      }
    } catch (_) {
      // Invalid legacy preference, or no storage in a test/embed.
    }
    final scope = ref;
    scheduleMicrotask(() {
      if (scope.mounted && revision == _revision) unawaited(refresh());
    });
    return _automatic;
  }

  /// Explicit choices win over any previous in-flight GPS reading.
  Future<void> select(LocalArea? area) async {
    _revision++;
    _pending = null;
    final manual = area == null
        ? null
        : LocalArea(region: area.region, district: area.district);
    state = manual == null
        ? _nationwide
        : LocalAreaSelection(LocalAreaMode.manual, manual);
    await _remember(
      manual == null
          ? 'all'
          : jsonEncode({'region': manual.region, 'district': manual.district}),
    );
  }

  Future<void> _remember(String? selection) async {
    try {
      final prefs = ref.read(sharedPreferencesProvider);
      if (selection == null) {
        await prefs.remove(_key);
      } else {
        await prefs.setString(_key, selection);
      }
    } catch (_) {
      // The in-memory choice still applies if local storage is unavailable.
    }
  }

  /// Silent cold-start, resume and pull-to-refresh path.
  Future<bool> refresh() {
    if (state.mode != LocalAreaMode.automatic) return Future.value(false);
    return _pending ??= _detect(prompt: false);
  }

  /// Only a deliberate tap may prompt. If it fails, leave an existing
  /// manual/nationwide selection intact.
  Future<bool> useDeviceLocation() => _pending = _detect(prompt: true);

  Future<bool> _detect({required bool prompt}) async {
    final scope = ref;
    final revision = ++_revision;
    LocalArea? area;
    try {
      final point = await scope
          .read(permissionServiceProvider)
          .approximatePosition(requestPermission: prompt);
      if (point != null && scope.mounted && revision == _revision) {
        area = await locateArea(point.lat, point.lng);
      }
    } catch (_) {
      // Unsupported device or unavailable local boundary data.
    }
    if (!scope.mounted || revision != _revision) return false;
    _pending = null;
    if (area == null) {
      // Don't keep showing the previous city if permission was revoked.
      if (state.mode == LocalAreaMode.automatic) state = _automatic;
      return false;
    }
    state = LocalAreaSelection(LocalAreaMode.automatic, area);
    // Never persist a fix, even a coarse one.
    if (prompt) await _remember(null);
    return true;
  }
}

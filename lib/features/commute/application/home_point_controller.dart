import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/config/env.dart';
import '../../../core/storage/local_cache.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../domain/home_point.dart';

/// The seeker's home point, or null until they set one.
///
/// Read order: the exact point saved on this device; failing that, the coarse
/// copy on the profile (so a reinstall or a second phone still measures
/// distances, just less precisely). Writing saves the exact point locally and
/// the coarse one to `profiles.lat/lng`. Only active applications with
/// separate consent expose a further rounded area to the employer.
class HomePointController extends Notifier<HomePoint?> {
  @override
  HomePoint? build() {
    // Rebuilt per account: the local copy is tagged with the owner's id, so a
    // second account on the same phone never inherits someone else's home.
    final uid = ref.watch(currentUserIdProvider) ?? '';
    final raw = _prefs?.getString(CacheKeys.homePoint);
    final local = raw != null && raw.startsWith('$uid|')
        ? HomePoint.tryParse(raw.substring(uid.length + 1))
        : null;
    if (local == null) _loadFromProfile();
    return local;
  }

  String get _owner => ref.read(currentUserIdProvider) ?? '';

  SharedPreferences? get _prefs {
    try {
      return ref.read(sharedPreferencesProvider);
    } catch (_) {
      // Widget tests that never boot the app have no prefs override; the
      // home point is then simply unset.
      return null;
    }
  }

  Future<void> _loadFromProfile() async {
    if (!Env.hasSupabase) return;
    final scope = ref;
    try {
      final client = ref.read(supabaseClientProvider);
      final uid = client.auth.currentUser?.id;
      if (uid == null) return;
      final row = await client
          .from('profiles')
          .select('lat, lng')
          .eq('id', uid)
          .maybeSingle();
      final lat = (row?['lat'] as num?)?.toDouble();
      final lng = (row?['lng'] as num?)?.toDouble();
      // A previous account's request may finish after a sign-out or switch.
      if (lat != null &&
          lng != null &&
          scope.mounted &&
          uid == _owner &&
          state == null) {
        state = HomePoint(lat, lng);
      }
    } catch (_) {
      // Offline or signed out: distances just stay hidden until it's set.
    }
  }

  /// Saves [point] as home. The local save is what the UI uses; the profile
  /// write is best-effort and returns false if it failed.
  Future<bool> set(HomePoint point) async {
    final owner = _owner;
    final scope = ref;
    state = point;
    await _prefs?.setString(CacheKeys.homePoint, '$owner|${point.encode()}');
    if (!scope.mounted || _owner != owner) return false;
    if (!Env.hasSupabase) return true;
    try {
      final client = ref.read(supabaseClientProvider);
      final uid = client.auth.currentUser?.id;
      if (uid == null || uid != owner) return false;
      final c = point.coarse;
      await client
          .from('profiles')
          .update({'lat': c.lat, 'lng': c.lng})
          .eq('id', uid);
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Forgets the home point here and on the profile.
  Future<void> clear() async {
    final owner = _owner;
    final scope = ref;
    state = null;
    await _prefs?.remove(CacheKeys.homePoint);
    if (!scope.mounted || !Env.hasSupabase || _owner != owner) return;
    try {
      final client = ref.read(supabaseClientProvider);
      final uid = client.auth.currentUser?.id;
      if (uid == null || uid != owner) return;
      await client
          .from('profiles')
          .update({'lat': null, 'lng': null})
          .eq('id', uid);
    } catch (_) {}
  }
}

final homePointProvider = NotifierProvider<HomePointController, HomePoint?>(
  HomePointController.new,
);

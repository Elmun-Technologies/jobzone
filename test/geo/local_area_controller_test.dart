import 'dart:async';
import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:geolocator/geolocator.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/features/commute/application/home_point_controller.dart';
import 'package:jobzone/features/commute/domain/home_point.dart';
import 'package:jobzone/features/geo/application/local_area_controller.dart';
import 'package:jobzone/features/geo/domain/local_area.dart';
import 'package:jobzone/features/profile/data/profile_repository.dart';
import 'package:jobzone/features/profile/domain/user_profile.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _LocationPlugin extends GeolocatorPlatform {
  int checks = 0;
  int requests = 0;
  int fixes = 0;
  LocationPermission permission = LocationPermission.whileInUse;
  LocationPermission decision = LocationPermission.denied;
  bool enabled = true;
  LocationSettings? settings;
  Future<Position> Function() position = () async => _sample();

  @override
  Future<LocationPermission> checkPermission() async {
    checks++;
    return permission;
  }

  @override
  Future<LocationPermission> requestPermission() async {
    requests++;
    return permission = decision;
  }

  @override
  Future<bool> isLocationServiceEnabled() async => enabled;

  @override
  Future<Position> getCurrentPosition({LocationSettings? locationSettings}) {
    fixes++;
    settings = locationSettings;
    return position();
  }
}

Position _sample({
  DateTime? timestamp,
  double lat = 41.311234,
  double lng = 69.279876,
}) => Position(
  latitude: lat,
  longitude: lng,
  timestamp: timestamp ?? DateTime.now(),
  accuracy: 750,
  altitude: 0,
  altitudeAccuracy: 0,
  heading: 0,
  headingAccuracy: 0,
  speed: 0,
  speedAccuracy: 0,
);

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  late _LocationPlugin plugin;
  late SharedPreferences prefs;

  setUp(() async {
    final original = GeolocatorPlatform.instance;
    addTearDown(() => GeolocatorPlatform.instance = original);
    plugin = _LocationPlugin();
    GeolocatorPlatform.instance = plugin;
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
  });

  List<Override> overrides(String? uid) => [
    currentUserIdProvider.overrideWithValue(uid),
    sharedPreferencesProvider.overrideWithValue(prefs),
    currentProfileProvider.overrideWith(
      (_) async => const UserProfile(city: 'Samarkand'),
    ),
  ];

  ProviderContainer build({String? uid}) {
    final container = ProviderContainer(overrides: overrides(uid));
    addTearDown(container.dispose);
    return container;
  }

  test(
    'cold start and foreground refresh use one coarse fix without persisting it',
    () async {
      final c = build();
      c.read(localAreaLifecycleProvider);
      await Future<void>.delayed(Duration.zero);
      expect(plugin.checks, 1);
      expect(plugin.fixes, 1);
      expect(plugin.requests, 0);
      final ctrl = c.read(localAreaControllerProvider.notifier);
      if (c.read(localAreaProvider) == null) await ctrl.refresh();
      final area = c.read(localAreaProvider)!;
      expect(area.region, 'Toshkent shahri');
      expect(area.lat, 41.31);
      expect(area.lng, 69.28);
      expect(plugin.settings?.accuracy, LocationAccuracy.low);
      expect(plugin.settings?.timeLimit, const Duration(seconds: 8));
      expect(plugin.fixes, 1);

      plugin.position = () async => _sample(lat: 39.653, lng: 66.96);
      binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      expect(plugin.checks, 2);
      await ctrl.refresh();
      expect(c.read(localAreaProvider)?.region, 'Samarqand');
      expect(plugin.fixes, 2);
      expect(plugin.requests, 0);
      expect(prefs.getKeys(), isEmpty);
    },
  );

  test(
    'silent denial, permanent denial and unavailable GPS never prompt',
    () async {
      final c = build();
      final controller = c.read(localAreaControllerProvider.notifier);
      plugin.permission = LocationPermission.denied;
      expect(await controller.refresh(), isFalse);
      expect(c.read(localAreaProvider), isNull);
      plugin.permission = LocationPermission.deniedForever;
      expect(await controller.useDeviceLocation(), isFalse);
      plugin.permission = LocationPermission.always;
      plugin.enabled = false;
      expect(await controller.refresh(), isFalse);
      expect(plugin.requests, 0);
      expect(plugin.fixes, 0);
    },
  );

  test(
    'stale fix, GPS timeout or revoked permission clears a previous fix',
    () async {
      final c = build();
      final controller = c.read(localAreaControllerProvider.notifier);
      expect(await controller.refresh(), isTrue);
      plugin.position = () async =>
          _sample(timestamp: DateTime.now().subtract(const Duration(hours: 2)));
      expect(await controller.refresh(), isFalse);
      expect(c.read(localAreaProvider), isNull);
      plugin.position = () => throw TimeoutException('offline');
      expect(await controller.refresh(), isFalse);
      plugin.position = () async => _sample(lat: 53, lng: 45);
      expect(await controller.refresh(), isFalse);
      plugin.position = () async => _sample();
      expect(await controller.refresh(), isTrue);
      plugin.permission = LocationPermission.denied;
      expect(await controller.refresh(), isFalse);
      expect(c.read(localAreaProvider), isNull);
      expect(plugin.requests, 0);
    },
  );

  test(
    'manual choice wins a race, persists by account, and survives a failed opt-in',
    () async {
      final pending = Completer<Position>();
      plugin.position = () => pending.future;
      final c = build(uid: 'a');
      final ctrl = c.read(localAreaControllerProvider.notifier);
      final gps = ctrl.refresh();
      await Future<void>.delayed(Duration.zero);
      expect(plugin.fixes, 1);
      const district = LocalArea(
        region: 'Toshkent shahri',
        district: 'Chilonzor',
      );
      await ctrl.select(
        const LocalArea(
          region: 'Toshkent shahri',
          district: 'Chilonzor',
          lat: 41.277777,
          lng: 69.211111,
        ),
      );
      pending.complete(_sample());
      expect(await gps, isFalse);
      expect(c.read(localAreaProvider), district);
      expect(jsonDecode(prefs.getString('${CacheKeys.localArea}.a')!), {
        'region': district.region,
        'district': district.district,
      });

      final restarted = build(uid: 'a');
      expect(restarted.read(localAreaProvider), district);
      final next = restarted.read(localAreaControllerProvider.notifier);
      expect(await next.refresh(), isFalse);
      expect(plugin.checks, 1);
      plugin.permission = LocationPermission.denied;
      expect(await next.useDeviceLocation(), isFalse);
      expect(plugin.requests, 1);
      expect(restarted.read(localAreaProvider), district);
      restarted.updateOverrides(overrides('b'));
      expect(
        restarted.read(localAreaControllerProvider).mode,
        LocalAreaMode.automatic,
      );
      restarted.updateOverrides(overrides('a'));
      expect(restarted.read(localAreaProvider), district);

      plugin.decision = LocationPermission.whileInUse;
      expect(
        await restarted
            .read(localAreaControllerProvider.notifier)
            .useDeviceLocation(),
        isTrue,
      );
      expect(prefs.getKeys(), isEmpty);
      expect(restarted.read(localAreaProvider)?.lat, 41.31);
    },
  );

  test(
    'profile and home are fallbacks, nationwide suppresses both across launches',
    () async {
      plugin.permission = LocationPermission.denied;
      final c = build(uid: 'a');
      final ctrl = c.read(localAreaControllerProvider.notifier);
      expect(await ctrl.refresh(), isFalse);
      await c.read(currentProfileProvider.future);
      expect(c.read(localAreaProvider)?.region, 'Samarqand');
      final home = c.read(homePointProvider.notifier);
      final arrived = Completer<LocalArea>();
      c.listen(localAreaProvider, (_, next) {
        if (next?.lat != null && !arrived.isCompleted) arrived.complete(next);
      });
      await home.set(const HomePoint(41.31234, 69.27654));
      final fallback = await arrived.future.timeout(const Duration(seconds: 4));
      expect(fallback.lat, 41.31);
      expect(fallback.region, 'Toshkent shahri');
      await ctrl.select(null);
      await home.set(const HomePoint(41.31, 69.26));
      expect(c.read(localAreaProvider), isNull);
      plugin.permission = LocationPermission.whileInUse;
      final next = build(uid: 'a');
      expect(next.read(localAreaProvider), isNull);
      expect(
        next.read(localAreaControllerProvider).mode,
        LocalAreaMode.nationwide,
      );
      await next.read(currentProfileProvider.future);
      expect(
        await next.read(localAreaControllerProvider.notifier).refresh(),
        isFalse,
      );
      expect(next.read(localAreaProvider), isNull);
      expect(plugin.fixes, 0);
    },
  );
}

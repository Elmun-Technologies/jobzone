import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:permission_handler/permission_handler.dart';

/// Thin wrapper over the native permission/location plugins.
class PermissionService {
  Future<bool> requestNotifications() async {
    final status = await Permission.notification.request();
    return status.isGranted;
  }

  Future<bool> requestLocation() => _locationGranted(prompt: true);

  Future<bool> _locationGranted({required bool prompt}) async {
    var permission = await Geolocator.checkPermission();
    if (prompt && permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    return permission == LocationPermission.always ||
        permission == LocationPermission.whileInUse;
  }

  /// One foreground reading for discovery. Never expose a precise fix to
  /// consumers or let a routine refresh bring up the permission dialog.
  Future<({double lat, double lng})?> approximatePosition({
    required bool requestPermission,
  }) async {
    try {
      if (!await _locationGranted(prompt: requestPermission)) return null;
      if (!await Geolocator.isLocationServiceEnabled()) return null;
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.low,
          timeLimit: Duration(seconds: 8),
        ),
      );
      // Some providers can return an old fix even for a one-shot request.
      if (DateTime.now().difference(position.timestamp).abs() >
          const Duration(minutes: 15)) {
        return null;
      }
      double coarse(double value) => (value * 100).round() / 100;
      return (lat: coarse(position.latitude), lng: coarse(position.longitude));
    } catch (_) {
      // Missing plugin, disabled service, revoked permission or GPS timeout.
      return null;
    }
  }

  Future<Position?> currentPosition() async {
    if (!await requestLocation()) return null;
    if (!await Geolocator.isLocationServiceEnabled()) return null;
    return Geolocator.getCurrentPosition();
  }
}

final permissionServiceProvider = Provider<PermissionService>(
  (ref) => PermissionService(),
);

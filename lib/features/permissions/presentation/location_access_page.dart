import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:iconsax_plus/iconsax_plus.dart';

import '../../../app/router/routes.dart';
import '../../../localization/l10n_extension.dart';
import '../../geo/application/local_area_controller.dart';
import 'widgets/permission_scaffold.dart';

class LocationAccessPage extends ConsumerStatefulWidget {
  const LocationAccessPage({super.key});

  @override
  ConsumerState<LocationAccessPage> createState() => _LocationAccessPageState();
}

class _LocationAccessPageState extends ConsumerState<LocationAccessPage> {
  bool _loading = false;
  bool _failed = false;

  Future<void> _allow() async {
    if (_loading) return;
    setState(() => _loading = true);
    final ok = await ref
        .read(localAreaControllerProvider.notifier)
        .useDeviceLocation();
    if (!mounted) return;
    setState(() {
      _loading = false;
      _failed = !ok;
    });
    if (ok && ModalRoute.of(context)?.isCurrent == true) {
      context.push(Routes.permNotifications);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return PermissionScaffold(
      icon: IconsaxPlusBold.location,
      title: l.permLocationTitle,
      body: _failed ? l.geoUnavailable : l.permLocationBody,
      primaryLabel: l.allowLocationAccess,
      loading: _loading,
      onPrimary: _allow,
      secondaryLabel: l.enterManually,
      onSecondary: () => context.push(Routes.permLocationManual),
      tertiaryLabel: l.maybeLater,
      onTertiary: () => context.push(Routes.permNotifications),
    );
  }
}

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../core/feedback/feedback_settings.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';

class SettingsPage extends ConsumerWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.settings),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.lg,
                ),
                children: [
                  JzGroup(
                    children: [
                      JzGroupTile(
                        icon: Icons.notifications_none_rounded,
                        label: l.notificationSettings,
                        onTap: () =>
                            context.push(Routes.accountNotificationSettings),
                      ),
                      JzGroupTile(
                        icon: Icons.contrast_rounded,
                        label: l.appearance,
                        value: switch (ref.watch(themeModeControllerProvider)) {
                          ThemeMode.dark => l.themeDark,
                          ThemeMode.light => l.themeLight,
                          ThemeMode.system => l.themeSystem,
                        },
                        onTap: () => _pickTheme(context, ref),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  const _FeedbackGroup(),
                  const SizedBox(height: AppSpacing.md),
                  JzGroup(
                    children: [
                      JzGroupTile(
                        icon: Icons.lock_outline_rounded,
                        label: l.passwordManager,
                        onTap: () => context.push(Routes.accountPassword),
                      ),
                      JzGroupTile(
                        icon: Icons.delete_outline_rounded,
                        label: l.deleteAccount,
                        danger: true,
                        onTap: () => _confirmDelete(context, ref),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _pickTheme(BuildContext context, WidgetRef ref) async {
    final l = context.l10n;
    final current = ref.read(themeModeControllerProvider);
    final picked = await showModalBottomSheet<ThemeMode>(
      context: context,
      builder: (c) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            0,
            AppSpacing.lg,
            AppSpacing.lg,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.xs,
                  0,
                  0,
                  AppSpacing.md,
                ),
                child: Text(l.appearance, style: c.text.headlineSmall),
              ),
              JzGroup(
                children: [
                  for (final (mode, label, icon) in [
                    (ThemeMode.dark, l.themeDark, Icons.dark_mode_outlined),
                    (ThemeMode.light, l.themeLight, Icons.light_mode_outlined),
                    (
                      ThemeMode.system,
                      l.themeSystem,
                      Icons.phone_iphone_rounded,
                    ),
                  ])
                    JzGroupTile(
                      icon: icon,
                      label: label,
                      trailing: JzRadio(selected: mode == current),
                      onTap: () => Navigator.pop(c, mode),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
    if (picked != null) {
      await ref.read(themeModeControllerProvider.notifier).setThemeMode(picked);
    }
  }

  Future<void> _confirmDelete(BuildContext context, WidgetRef ref) async {
    final l = context.l10n;
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => _DeleteConfirmDialog(),
    );
    if (ok != true) return;
    if (!context.mounted) return;

    final messenger = ScaffoldMessenger.of(context);
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l.deleteAccountInProgress)));

    try {
      final client = ref.read(supabaseClientProvider);
      final res = await client.functions.invoke('delete-account');
      final data = res.data;
      if (data is! Map || data['ok'] != true) {
        throw StateError('delete_failed');
      }
      await client.auth.signOut();
      if (!context.mounted) return;
      // Router guards will route the signed-out session back to welcome.
      GoRouter.of(context).go(Routes.welcome);
    } catch (_) {
      if (!context.mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l.deleteAccountError)));
    }
  }
}

class _DeleteConfirmDialog extends StatefulWidget {
  @override
  State<_DeleteConfirmDialog> createState() => _DeleteConfirmDialogState();
}

class _DeleteConfirmDialogState extends State<_DeleteConfirmDialog> {
  final _controller = TextEditingController();
  bool _canDelete = false;

  @override
  void initState() {
    super.initState();
    _controller.addListener(() {
      final match = _controller.text.trim().toUpperCase() == 'DELETE';
      if (match != _canDelete) setState(() => _canDelete = match);
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return AlertDialog(
      title: Text(l.deleteAccount),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l.deleteAccountWarning),
          const SizedBox(height: AppSpacing.md),
          TextField(
            controller: _controller,
            autofocus: true,
            textCapitalization: TextCapitalization.characters,
            decoration: InputDecoration(
              hintText: 'DELETE',
              labelText: l.deleteAccountTypeConfirm,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: Text(l.cancel),
        ),
        FilledButton(
          onPressed: _canDelete ? () => Navigator.of(context).pop(true) : null,
          style: FilledButton.styleFrom(
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
          child: Text(l.deleteAccount),
        ),
      ],
    );
  }
}

/// Brand sounds and vibration switches. Vibration is hidden on web, where
/// browsers give no haptics.
class _FeedbackGroup extends ConsumerWidget {
  const _FeedbackGroup();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final settings = ref.watch(feedbackSettingsProvider);
    final controller = ref.read(feedbackSettingsProvider.notifier);
    return JzGroup(
      children: [
        JzGroupTile(
          icon: Icons.volume_up_outlined,
          label: l.soundEffects,
          trailing: MergeSemantics(
            child: Semantics(
              label: l.soundEffects,
              child: Switch.adaptive(
                value: settings.sounds,
                onChanged: controller.setSounds,
              ),
            ),
          ),
          onTap: () => controller.setSounds(!settings.sounds),
        ),
        if (!kIsWeb)
          JzGroupTile(
            icon: Icons.vibration_rounded,
            label: l.vibration,
            trailing: MergeSemantics(
              child: Semantics(
                label: l.vibration,
                child: Switch.adaptive(
                  value: settings.haptics,
                  onChanged: controller.setHaptics,
                ),
              ),
            ),
            onTap: () => controller.setHaptics(!settings.haptics),
          ),
      ],
    );
  }
}

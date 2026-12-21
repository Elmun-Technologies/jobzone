import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../shared/enums/enums.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../profile/data/profile_repository.dart';
import '../../profile/data/cv_repository.dart';
import '../../auth/presentation/widgets/legal_links.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';

class PrivacyPolicyPage extends ConsumerWidget {
  const PrivacyPolicyPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final profile = ref.watch(currentProfileProvider);
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.privacyPolicy),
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
                  profile.when(
                    data: (p) => p?.role == UserRole.jobSeeker
                        ? _AreaSharing(enabled: p!.shareCommuteArea)
                        : const SizedBox.shrink(),
                    loading: () => const LinearProgressIndicator(),
                    error: (_, _) => TextButton(
                      onPressed: () => ref.invalidate(currentProfileProvider),
                      child: Text(l.retry),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  _Section(
                    title: l.cancelationPolicy,
                    body: l.privacyCancelBody,
                  ),
                  const LegalLinks(fullLabels: true),
                  const SizedBox(height: AppSpacing.lg),
                  _Section(title: l.termsCondition, body: l.privacyTermsBody),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.body});
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.xl),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: context.text.titleMedium?.copyWith(
              color: colors.primary,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          Text(
            body,
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

class _AreaSharing extends ConsumerStatefulWidget {
  const _AreaSharing({required this.enabled});
  final bool enabled;
  @override
  ConsumerState<_AreaSharing> createState() => _AreaSharingState();
}

class _AreaSharingState extends ConsumerState<_AreaSharing> {
  bool _busy = false;
  Future<void> _save(bool next) async {
    setState(() => _busy = true);
    try {
      await ref.read(cvRepositoryProvider).setShareCommuteArea(next);
      if (!mounted) return;
      ref.invalidate(currentProfileProvider);
      await ref.read(currentProfileProvider.future);
    } catch (_) {
      if (mounted) showErrorSnack(context, context.l10n.errUnknown);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => SwitchListTile.adaptive(
    contentPadding: EdgeInsets.zero,
    title: Text(context.l10n.shareCommuteArea),
    subtitle: Text(context.l10n.shareCommuteHelp),
    value: widget.enabled,
    onChanged: _busy ? null : _save,
  );
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../localization/locale_controller.dart';
import '../../../shared/providers/app_flags.dart';

/// First-run language picker — the very first screen, before the onboarding
/// slides, so everything that follows is already in the user's language.
/// Selecting a language previews it live (the whole UI re-renders via
/// `localeControllerProvider`); "Continue" persists the choice so the router
/// guard never shows this screen again.
class FirstRunLanguagePage extends ConsumerStatefulWidget {
  const FirstRunLanguagePage({super.key});

  @override
  ConsumerState<FirstRunLanguagePage> createState() =>
      _FirstRunLanguagePageState();
}

class _FirstRunLanguagePageState extends ConsumerState<FirstRunLanguagePage> {
  // Preselect the phone's language when we speak it (many phones in
  // Uzbekistan run in Russian), otherwise Uzbek, the product's first language.
  late String _selected =
      ref.read(localeControllerProvider)?.languageCode ?? _deviceDefault();

  static String _deviceDefault() {
    final device =
        WidgetsBinding.instance.platformDispatcher.locale.languageCode;
    return device == 'ru' ? 'ru' : 'uz';
  }

  @override
  void initState() {
    super.initState();
    // With no saved locale the app renders in the device language, so an
    // English phone saw this screen in English with "O'zbekcha" ticked.
    // Preview the preselected language from the first frame instead.
    if (ref.read(localeControllerProvider) == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _select(_selected);
      });
    }
  }

  void _select(String code) {
    setState(() => _selected = code);
    // Live preview: rebuild the app in the chosen language immediately.
    ref.read(localeControllerProvider.notifier).setLocale(Locale(code));
  }

  Future<void> _continue() async {
    // Cover the case where the user never tapped a row (keeps the default).
    await ref
        .read(localeControllerProvider.notifier)
        .setLocale(Locale(_selected));
    await ref.read(appFlagsProvider.notifier).markLanguageChosen();
    if (mounted) context.go(Routes.onboarding);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;

    return Scaffold(
      body: SafeArea(
        child: JzFillViewport(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: AppSpacing.lg),
              // A small ink tile, left-aligned with the title: inside this
              // stretch column a bare Container became a full-width volt bar.
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: colors.textPrimary,
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  child: Icon(Icons.translate_rounded, color: colors.surface),
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
              HighlightText(
                l.chooseLanguageTitle,
                highlightColor: colors.primary,
                style: context.text.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w800,
                  height: 1.2,
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(
                l.chooseLanguageSubtitle,
                style: context.text.bodyMedium?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              for (final (label, code) in [
                (l.langUzbek, 'uz'),
                (l.langRussian, 'ru'),
                (l.langEnglish, 'en'),
              ]) ...[
                _LanguageTile(
                  label: label,
                  selected: _selected == code,
                  onTap: () => _select(code),
                ),
                const SizedBox(height: AppSpacing.md),
              ],
              const Spacer(),
              JzPrimaryButton(label: l.continueLabel, onPressed: _continue),
              const SizedBox(height: AppSpacing.sm),
            ],
          ),
        ),
      ),
    );
  }
}

class _LanguageTile extends StatelessWidget {
  const _LanguageTile({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Material(
      color: colors.surface,
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.lg,
          ),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppRadius.lg),
            border: Border.all(
              color: selected ? colors.primary : colors.border,
              width: selected ? 2 : 1,
            ),
          ),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: context.text.titleMedium?.copyWith(
                    fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                  ),
                ),
              ),
              JzRadio(selected: selected),
            ],
          ),
        ),
      ),
    );
  }
}

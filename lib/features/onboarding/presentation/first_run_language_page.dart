import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../localization/locale_controller.dart';
import '../../../shared/providers/app_flags.dart';
import 'widgets/photo_backdrop.dart';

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
    return FirstRunTheme(child: Builder(builder: _build));
  }

  Widget _build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final langs = [
      (l.langUzbek, 'uz', const _UzFlag()),
      (l.langRussian, 'ru', const _RuFlag()),
      (l.langEnglish, 'en', const _UkFlag()),
    ];

    return Scaffold(
      backgroundColor: colors.background,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // A faint volt glow off the top edge — the canvas's one light
          // source, so the first screen isn't a flat black sheet.
          Positioned(
            top: -220,
            left: -120,
            right: -120,
            height: 420,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  colors: [
                    colors.accent.withValues(alpha: 0.16),
                    colors.accent.withValues(alpha: 0),
                  ],
                ),
              ),
            ),
          ),
          SafeArea(
            child: JzFillViewport(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.xl,
                AppSpacing.md,
                AppSpacing.xl,
                AppSpacing.lg,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: Image.asset(
                        'assets/icon/icon.png',
                        width: 40,
                        height: 40,
                        errorBuilder: (context, _, _) => Container(
                          width: 40,
                          height: 40,
                          color: context.colors.accent,
                        ),
                      ),
                    ),
                  ),
                  const Expanded(child: SizedBox(height: AppSpacing.xxl)),
                  HighlightText(
                    l.chooseLanguageTitle,
                    highlightColor: colors.accent,
                    style: context.text.displayMedium?.copyWith(
                      color: colors.textPrimary,
                      height: 1.06,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    l.chooseLanguageSubtitle,
                    style: context.text.bodyLarge?.copyWith(
                      color: colors.textSecondary,
                      height: 1.45,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  Container(
                    decoration: BoxDecoration(
                      color: colors.surface,
                      borderRadius: BorderRadius.circular(AppRadius.xl),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      children: [
                        for (final (i, (label, code, flag)) in langs.indexed)
                          _LanguageRow(
                            label: label,
                            flag: flag,
                            selected: _selected == code,
                            divider: i > 0,
                            onTap: () => _select(code),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  JzPrimaryButton(label: l.continueLabel, onPressed: _continue),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// A grouped-list row: the flag in a raised tile, the language's own name,
/// a radio. Rows after the first carry a hairline inset to the text column.
class _LanguageRow extends StatelessWidget {
  const _LanguageRow({
    required this.label,
    required this.flag,
    required this.selected,
    required this.divider,
    required this.onTap,
  });

  final String label;
  final Widget flag;
  final bool selected;
  final bool divider;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.only(left: AppSpacing.md),
          child: Row(
            children: [
              Container(
                width: 48,
                height: 48,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: colors.surfaceVariant,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: SizedBox(width: 30, height: 20, child: flag),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Container(
                  constraints: const BoxConstraints(minHeight: 72),
                  padding: const EdgeInsets.only(right: AppSpacing.lg),
                  decoration: BoxDecoration(
                    border: divider
                        ? Border(top: BorderSide(color: colors.border))
                        : null,
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          label,
                          style: context.text.titleMedium?.copyWith(
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                      JzRadio(selected: selected),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ── flags (drawn, so they render identically on every platform) ───────────

class _Stripes extends StatelessWidget {
  const _Stripes(this.colors);
  final List<Color> colors;

  @override
  Widget build(BuildContext context) {
    // Stretch: a ColoredBox with no child is zero-wide in a plain Column.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [for (final c in colors) Expanded(child: ColoredBox(color: c))],
    );
  }
}

/// Uzbekistan: blue / white / green, split by thin red fimbriations.
class _UzFlag extends StatelessWidget {
  const _UzFlag();

  @override
  Widget build(BuildContext context) {
    const blue = Color(0xFF0099B5);
    const green = Color(0xFF1EB53A);
    const red = Color(0xFFCE1126);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Expanded(flex: 10, child: ColoredBox(color: blue)),
        const Expanded(flex: 1, child: ColoredBox(color: red)),
        Expanded(flex: 8, child: Container(color: Colors.white)),
        const Expanded(flex: 1, child: ColoredBox(color: red)),
        const Expanded(flex: 10, child: ColoredBox(color: green)),
      ],
    );
  }
}

class _RuFlag extends StatelessWidget {
  const _RuFlag();

  @override
  Widget build(BuildContext context) =>
      const _Stripes([Colors.white, Color(0xFF0039A6), Color(0xFFD52B1E)]);
}

class _UkFlag extends StatelessWidget {
  const _UkFlag();

  @override
  Widget build(BuildContext context) =>
      CustomPaint(painter: _UkPainter(), size: Size.infinite);
}

class _UkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    canvas.drawRect(
      Offset.zero & size,
      Paint()..color = const Color(0xFF012169),
    );
    void line(Color c, double width, Offset a, Offset b) => canvas.drawLine(
      a,
      b,
      Paint()
        ..color = c
        ..strokeWidth = width,
    );
    // Saltires: white, then a thin red over it.
    for (final (c, sw) in [
      (Colors.white, h * 0.2),
      (const Color(0xFFC8102E), h * 0.07),
    ]) {
      line(c, sw, Offset.zero, Offset(w, h));
      line(c, sw, Offset(w, 0), Offset(0, h));
    }
    // St George's cross: white band, red core.
    for (final (c, sw) in [
      (Colors.white, h * 0.34),
      (const Color(0xFFC8102E), h * 0.2),
    ]) {
      line(c, sw, Offset(w / 2, 0), Offset(w / 2, h));
      line(c, sw, Offset(0, h / 2), Offset(w, h / 2));
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../design_system/design_system.dart';

/// The first-run screens (language, onboarding, welcome) always render in the
/// dark theme, whatever the user later picks in Settings: they sit on
/// full-bleed photography, and paper type on a graded photo is the look.
class FirstRunTheme extends StatelessWidget {
  const FirstRunTheme({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Theme(data: AppTheme.dark(), child: child),
    );
  }
}

/// A full-bleed photograph graded into the canvas: a light scrim at the top
/// (so the status bar and the top controls read), clear through the middle,
/// then a long fall into the background colour where the type sits.
///
/// Photos are licensed Adobe Stock files kept in `assets/images/` (see the
/// README there). If one fails to decode the canvas colour shows instead —
/// never a broken-image glyph.
class PhotoBackdrop extends StatelessWidget {
  const PhotoBackdrop({
    super.key,
    required this.asset,
    this.alignment = Alignment.topCenter,
    this.fadeFrom = 0.38,
  });

  final String asset;
  final Alignment alignment;

  /// Where (0 = top, 1 = bottom) the fall into the canvas begins.
  final double fadeFrom;

  @override
  Widget build(BuildContext context) {
    final bg = context.colors.background;
    return Stack(
      fit: StackFit.expand,
      children: [
        ColoredBox(color: bg),
        Image.asset(
          asset,
          fit: BoxFit.cover,
          alignment: alignment,
          errorBuilder: (_, _, _) => const SizedBox.shrink(),
        ),
        DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              stops: [0, 0.16, fadeFrom, fadeFrom + 0.24, 1],
              colors: [
                bg.withValues(alpha: 0.55),
                bg.withValues(alpha: 0),
                bg.withValues(alpha: 0.08),
                bg.withValues(alpha: 0.86),
                bg,
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// "01 / 03" — the QClay step counter: the current step in paper, the total
/// in grey, tabular figures so it never jitters between steps.
class StepCounter extends StatelessWidget {
  const StepCounter({super.key, required this.index, required this.count});
  final int index;
  final int count;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    String two(int n) => n.toString().padLeft(2, '0');
    final base = context.text.labelLarge?.copyWith(
      fontFeatures: const [FontFeature.tabularFigures()],
      letterSpacing: 0.4,
    );
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: two(index + 1),
            style: base?.copyWith(color: colors.textPrimary),
          ),
          TextSpan(
            text: '  /  ${two(count)}',
            style: base?.copyWith(color: colors.textSecondary),
          ),
        ],
      ),
    );
  }
}

/// The big round volt "next" button.
class VoltArrowButton extends StatelessWidget {
  const VoltArrowButton({
    super.key,
    required this.onTap,
    required this.semanticLabel,
  });

  final VoidCallback onTap;
  final String semanticLabel;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Semantics(
      button: true,
      label: semanticLabel,
      excludeSemantics: true,
      child: Material(
        color: colors.accent,
        shape: const CircleBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox(
            width: 64,
            height: 64,
            child: Icon(
              Icons.arrow_forward_rounded,
              color: colors.onGold,
              size: 26,
            ),
          ),
        ),
      ),
    );
  }
}

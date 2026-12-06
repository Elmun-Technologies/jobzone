import 'package:flutter/material.dart';

import '../../theme/app_theme.dart';

/// Circular radio indicator matching the Figma design: an outline ring with a
/// filled brand dot when selected.
class JzRadio extends StatelessWidget {
  const JzRadio({super.key, required this.selected});

  final bool selected;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    // Selected: a filled disc with a centre dot — volt on dark, ink on
    // light. Idle: an open grey ring.
    final fill = dark ? colors.accent : colors.primary;
    final dot = dark ? colors.onGold : colors.onPrimary;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      width: 24,
      height: 24,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: selected ? fill : Colors.transparent,
        border: Border.all(
          color: selected ? fill : colors.textSecondary.withValues(alpha: 0.6),
          width: 1.5,
        ),
      ),
      child: selected
          ? Container(
              width: 9,
              height: 9,
              decoration: BoxDecoration(color: dot, shape: BoxShape.circle),
            )
          : null,
    );
  }
}

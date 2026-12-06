import 'package:flutter/material.dart';

import '../../theme/app_theme.dart';

/// Circular icon button (back, close, share, filters). A charcoal disc by
/// default; [filled] paints it in the primary (paper) colour.
class JzCircleButton extends StatelessWidget {
  const JzCircleButton({
    super.key,
    required this.icon,
    required this.onTap,
    this.filled = false,
    this.size = 48,
    this.semanticLabel,
  });

  final IconData icon;
  final VoidCallback onTap;
  final bool filled;
  final double size;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    // Dark: a raised charcoal disc with a faint rim (the control layer);
    // light: white with a hairline.
    final idle = dark ? colors.surfaceVariant : colors.surface;
    return Semantics(
      button: true,
      label: semanticLabel,
      child: Material(
        color: filled ? colors.primary : idle,
        shape: CircleBorder(
          side: filled ? BorderSide.none : BorderSide(color: colors.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox(
            width: size,
            height: size,
            child: Icon(
              icon,
              size: size * 0.42,
              color: filled ? colors.onPrimary : colors.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}

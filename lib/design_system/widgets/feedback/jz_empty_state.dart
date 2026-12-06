import 'package:flutter/material.dart';

import '../../theme/app_spacing.dart';
import '../../theme/app_theme.dart';
import '../motion/jz_motion.dart';

/// Friendly empty/placeholder state with an icon, title and optional action.
/// The icon sits in a volt-lit disc inside two faint rings (a ripple, so an
/// empty screen reads as "waiting for something", not "broken"), and the
/// whole thing eases in (fade + slight rise).
class JzEmptyState extends StatelessWidget {
  const JzEmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.action,
  });

  final IconData icon;
  final String title;
  final String? message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    // Scrolls when the space is shorter than the message (a small phone,
    // large text, or a short pane under a header) instead of overflowing.
    return Center(
      child: SingleChildScrollView(
        child: JzFadeSlideIn(
          dy: 14,
          scaleFrom: 0.96,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.xl),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _Ripple(icon: icon),
                const SizedBox(height: AppSpacing.lg),
                Text(
                  title,
                  style: context.text.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w400,
                    letterSpacing: -0.4,
                    height: 1.15,
                  ),
                  textAlign: TextAlign.center,
                ),
                if (message != null) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    message!,
                    style: context.text.bodyMedium?.copyWith(
                      color: colors.textSecondary,
                    ),
                    textAlign: TextAlign.center,
                  ),
                ],
                if (action != null) ...[
                  const SizedBox(height: AppSpacing.xl),
                  action!,
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The icon in a lit disc with two hairline rings around it.
class _Ripple extends StatelessWidget {
  const _Ripple({required this.icon});
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final tint = dark ? colors.accent : colors.primary;
    Widget ring(double size, double alpha) => Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(color: colors.border.withValues(alpha: alpha)),
      ),
    );
    return SizedBox(
      width: 168,
      height: 168,
      child: Stack(
        alignment: Alignment.center,
        children: [
          // A faint glow of the accent behind everything.
          Container(
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(
                colors: [
                  tint.withValues(alpha: dark ? 0.14 : 0.08),
                  tint.withValues(alpha: 0),
                ],
              ),
            ),
          ),
          ring(168, 0.5),
          ring(124, 0.9),
          Container(
            width: 80,
            height: 80,
            decoration: BoxDecoration(
              color: dark ? colors.surfaceVariant : colors.chipBackground,
              shape: BoxShape.circle,
            ),
            child: Icon(icon, size: 34, color: tint),
          ),
        ],
      ),
    );
  }
}

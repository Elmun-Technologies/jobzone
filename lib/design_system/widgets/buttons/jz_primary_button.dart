import 'package:flutter/material.dart';

import '../../../core/feedback/app_feedback.dart';
import '../../theme/app_theme.dart';
import '../motion/jz_motion.dart';

/// Primary call-to-action button with an integrated loading state and a light
/// haptic tap.
class JzPrimaryButton extends StatelessWidget {
  const JzPrimaryButton({
    super.key,
    required this.label,
    this.onPressed,
    this.loading = false,
    this.hapticOnPress = true,
    this.icon,
  });

  final String label;
  final VoidCallback? onPressed;
  final bool loading;

  /// Actions with their own completion cue should set this to false.
  final bool hapticOnPress;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final button = ElevatedButton(
      style: ElevatedButton.styleFrom(enableFeedback: false),
      onPressed: loading || onPressed == null
          ? null
          : () {
              if (hapticOnPress) AppFeedback.tap();
              onPressed!();
            },
      child: loading
          ? SizedBox(
              height: 22,
              width: 22,
              child: MediaQuery.disableAnimationsOf(context)
                  ? Icon(
                      Icons.hourglass_top_rounded,
                      size: 22,
                      semanticLabel: label,
                    )
                  : CircularProgressIndicator(
                      semanticsLabel: label,
                      strokeWidth: 2.4,
                      color: context.colors.onPrimary,
                    ),
            )
          : Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (icon != null) ...[
                  Icon(icon, size: 20),
                  const SizedBox(width: 8),
                ],
                Flexible(
                  child: Text(
                    label,
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
    );
    return loading || onPressed == null ? button : JzPressable(child: button);
  }
}

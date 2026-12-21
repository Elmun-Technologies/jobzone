import 'package:flutter/material.dart';

import '../../theme/app_theme.dart';
import '../buttons/jz_circle_button.dart';

/// A lightweight top bar matching the Figma design: a circular back button on
/// the left, an optional centered title, and optional trailing [actions]
/// (e.g. bookmark / share circular buttons).
class JzTopBar extends StatelessWidget {
  const JzTopBar({
    super.key,
    this.title,
    this.backFallback,
    this.actions = const [],
  });

  final String? title;

  /// Where to go if this screen was opened as the first route.
  final VoidCallback? backFallback;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final canPop = Navigator.of(context).canPop();
    return Row(
      children: [
        if (canPop || backFallback != null)
          JzCircleButton(
            icon: Icons.arrow_back_rounded,
            semanticLabel: MaterialLocalizations.of(context).backButtonTooltip,
            onTap: canPop
                ? () => Navigator.of(context).maybePop()
                : backFallback!,
          )
        else
          const SizedBox(width: 48),
        Expanded(
          child: Center(
            child: title == null
                ? const SizedBox.shrink()
                : Text(
                    title!,
                    style: context.text.titleLarge,
                    overflow: TextOverflow.ellipsis,
                  ),
          ),
        ),
        if (actions.isEmpty)
          const SizedBox(width: 48)
        else
          Row(mainAxisSize: MainAxisSize.min, children: actions),
      ],
    );
  }
}

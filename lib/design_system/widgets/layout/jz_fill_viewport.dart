import 'package:flutter/material.dart';

/// A full-screen layout that fills the viewport when its content fits — so a
/// `Spacer` or `Expanded` inside still pushes the CTA to the bottom — and
/// scrolls when it does not, as on a 320×568 phone or with the large text
/// many users set. A plain Column there overflowed the bottom edge and the
/// primary button became unreachable.
///
/// [child] is laid out under `IntrinsicHeight`, so it must not contain a
/// `LayoutBuilder` or a lazily-built list; it is meant for the short,
/// fixed screens (welcome, language, permissions), not for feeds.
class JzFillViewport extends StatelessWidget {
  const JzFillViewport({super.key, required this.child, this.padding});

  final Widget child;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    final inset = padding?.resolve(Directionality.of(context)).vertical ?? 0;
    return LayoutBuilder(
      builder: (context, box) => SingleChildScrollView(
        padding: padding,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            minHeight: (box.maxHeight - inset).clamp(0, double.infinity),
          ),
          child: IntrinsicHeight(child: child),
        ),
      ),
    );
  }
}

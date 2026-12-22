import 'package:flutter/widgets.dart';

/// Grows a small tappable thing (a text link, a chip, a compact toggle) to
/// the 48×48 minimum Android and iOS both ask for, without changing how it
/// looks: the extra room is transparent and [child] stays where [alignment]
/// puts it.
///
/// Put it INSIDE the GestureDetector/InkWell, so the room it adds is part of
/// what a thumb can hit; give a GestureDetector `HitTestBehavior.opaque`, or
/// taps on the empty band fall through. A screen reader hears it as a button;
/// a bare GestureDetector around a Text sounds like plain text.
class JzTapTarget extends StatelessWidget {
  const JzTapTarget({
    super.key,
    required this.child,
    this.alignment = Alignment.center,
  });

  /// The platforms' shared minimum (Material 48dp; iOS asks for 44pt).
  static const double minSize = 48;

  final Widget child;
  final AlignmentGeometry alignment;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      child: ConstrainedBox(
        constraints: const BoxConstraints(
          minWidth: minSize,
          minHeight: minSize,
        ),
        child: Align(
          alignment: alignment,
          widthFactor: 1,
          heightFactor: 1,
          child: child,
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';

void main() {
  testWidgets('a text link is announced as one tappable button', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(
      MaterialApp(
        home: Center(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () {},
            child: const JzTapTarget(child: Text('Kirish')),
          ),
        ),
      ),
    );

    expect(
      tester.getSemantics(find.text('Kirish')),
      matchesSemantics(label: 'Kirish', isButton: true, hasTapAction: true),
    );
    expect(
      tester.getSize(find.byType(JzTapTarget)).height,
      greaterThanOrEqualTo(JzTapTarget.minSize),
    );
    handle.dispose();
  });
}

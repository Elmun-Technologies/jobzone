import 'package:flutter/material.dart';

/// Layered, enamel-like chevrons drawn at the device's pixel density. The
/// one-shot entrance lives in the page's reduced-motion-aware wrapper.
class PlanArt extends CustomPainter {
  const PlanArt();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 160, size.height / 160);
    canvas.translate(80, 80);
    canvas.rotate(0.17);
    final shine = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..strokeJoin = StrokeJoin.round;
    final face = Path()
      ..moveTo(-55, -2)
      ..lineTo(-6, -31)
      ..quadraticBezierTo(0, -35, 6, -31)
      ..lineTo(55, -2)
      ..quadraticBezierTo(61, 2, 55, 6)
      ..lineTo(35, 18)
      ..lineTo(0, -2)
      ..lineTo(-35, 18)
      ..lineTo(-55, 6)
      ..quadraticBezierTo(-61, 2, -55, -2)
      ..close();
    const surface = Rect.fromLTWH(-60, -35, 120, 55);
    for (final i in [2, 1, 0]) {
      canvas.save();
      canvas.translate(0, i * 31 - 30);
      final color = const [
        Color(0xFFFF65BC),
        Color(0xFFE62189),
        Color(0xFFA20864),
      ][i];
      final side = Paint()
        ..shader = LinearGradient(
          colors: [
            const Color(0xFF851051),
            color,
            const Color(0xFF5E0033),
            const Color(0xFFB41068),
            color,
          ],
          stops: const [0, .19, .51, .8, 1],
        ).createShader(surface);
      for (var depth = 11; depth > 0; depth--) {
        canvas.drawPath(face.shift(Offset(0, depth.toDouble())), side);
      }
      canvas.drawPath(
        face,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              Color.lerp(color, Colors.white, i == 0 ? .94 : .53)!,
              color,
              Color.lerp(color, Colors.white, .47)!,
            ],
            stops: const [0, .64, 1],
          ).createShader(surface),
      );
      canvas.drawPath(
        face,
        shine..color = Colors.white.withValues(alpha: i == 0 ? .7 : .22),
      );
      canvas.restore();
    }
    canvas.restore();
    for (final (x, y, r) in const [
      (.15, .19, .07),
      (.85, .83, .054),
      (.95, .42, .027),
    ]) {
      final star = Path();
      canvas.save();
      canvas.translate(size.width * x, size.height * y);
      canvas.scale(size.width * r);
      star.moveTo(0, -1);
      star.quadraticBezierTo(.05, -.05, 1, 0);
      star.quadraticBezierTo(.05, .05, 0, 1);
      star.quadraticBezierTo(-.05, .05, -1, 0);
      star.quadraticBezierTo(-.05, -.05, 0, -1);
      canvas.drawPath(star, Paint()..color = Colors.white);
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(PlanArt oldDelegate) => false;
}

/// Repeats the rising profile along the unoccupied edge of a plan header.
class PlanStripes extends CustomPainter {
  const PlanStripes();

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = Colors.white.withValues(alpha: .11);
    for (var i = 0; i < 4; i++) {
      final x = size.width - 28.0 * i;
      canvas.drawPath(
        Path()
          ..moveTo(x, 0)
          ..lineTo(x + 17, 0)
          ..lineTo(x - 39, size.height)
          ..lineTo(x - 56, size.height)
          ..close(),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(PlanStripes oldDelegate) => false;
}

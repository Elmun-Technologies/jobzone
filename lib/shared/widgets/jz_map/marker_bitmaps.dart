import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';

import '../../../design_system/theme/app_typography.dart';
import 'jz_map_types.dart';

/// Renders small marker images for the Yandex map, which needs raster icons
/// rather than widgets. Pure `dart:ui` Canvas drawing (no widget tree); results
/// are cached by content so each distinct label/count is drawn once. Used only
/// by the mobile (Yandex) map — the OSM map draws the same look as widgets
/// ([JzPinStyle] holds the shared numbers).
///
/// Returns [ui.Image]s (what the official SDK's `ImageProvider` callback
/// expects). The SDK disposes the image it is handed after uploading it, so
/// callers must pass `image.clone()` — never the cached instance itself.
class MarkerBitmaps {
  MarkerBitmaps._();

  static final _cache = <String, ui.Image>{};

  static const _blue = Color(0xFF0D80F2); // "me" location — map convention
  static const _dpr = 3.0; // render at 3x for crisp icons on hi-dpi screens

  /// Room round every icon for its soft shadow (logical px).
  static const _shadowPad = 6.0;

  /// A white disc with the cluster [count] in ink — quiet, like the pills.
  static Future<ui.Image> clusterBubble(int count) =>
      _cached('cluster:$count', () => _cluster('$count'));

  /// The salary pill: white with ink figures, ink when [selected], an ink
  /// pill with a volt dot for a premium listing. Centred on its point (no
  /// tail), so callers anchor it (0.5, 0.5).
  ///
  /// [more] > 0 adds a small "+N" for the pins folded under this one.
  static Future<ui.Image> labelTag(
    String label, {
    bool selected = false,
    JzMarkerTier tier = JzMarkerTier.none,
    int more = 0,
  }) => _cached(
    'tag:$label|$selected|${tier.name}|$more',
    () => _pill(label, selected: selected, tier: tier, more: more),
  );

  /// The seeker's home: an ink disc with a white house.
  static Future<ui.Image> homeBadge() => _cached('home', _home);

  /// A blue dot for the user's own location.
  static Future<ui.Image> meDot() => _cached('me', _me);

  /// Decodes raw image bytes (e.g. a fetched logo) into a [ui.Image].
  static Future<ui.Image> decodeImage(Uint8List bytes) async {
    final codec = await ui.instantiateImageCodec(bytes);
    final frame = await codec.getNextFrame();
    return frame.image;
  }

  /// A circular [logo] with the [label] pill below it. Cached by [cacheKey]
  /// so a given company+title is composited once.
  static Future<ui.Image> markerWithLogo({
    required String cacheKey,
    required ui.Image logo,
    String? label,
    JzMarkerTier tier = JzMarkerTier.none,
    bool selected = false,
  }) => _cached(
    'logo:$cacheKey:${tier.name}:$selected',
    () => _withLogo(logo, label, tier, selected),
  );

  static Future<ui.Image> _cached(
    String key,
    Future<ui.Image> Function() build,
  ) async {
    final hit = _cache[key];
    if (hit != null) return hit;
    final img = await build();
    _cache[key] = img;
    return img;
  }

  static void _shadow(Canvas canvas, RRect shape) {
    canvas.drawRRect(
      shape.shift(const Offset(0, 2 * _dpr)),
      Paint()
        ..color = const Color(0x2E0A0A0A)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4 * _dpr),
    );
  }

  static TextPainter _text(
    String text,
    Color color,
    double size, {
    FontWeight weight = FontWeight.w700,
    double? maxWidth,
  }) => TextPainter(
    text: TextSpan(
      text: text,
      style: TextStyle(
        fontFamily: AppTypography.fontFamily,
        color: color,
        fontSize: size * _dpr,
        fontWeight: weight,
        fontFeatures: const [FontFeature.tabularFigures()],
        height: 1.1,
      ),
    ),
    maxLines: 1,
    ellipsis: '…',
    textDirection: TextDirection.ltr,
  )..layout(maxWidth: maxWidth ?? double.infinity);

  static Future<ui.Image> _pill(
    String label, {
    required bool selected,
    required JzMarkerTier tier,
    int more = 0,
  }) {
    final s = JzPinStyle.of(selected: selected, tier: tier);
    final pad = _shadowPad * _dpr;
    final tp = _text(
      label,
      s.foreground,
      JzPinStyle.fontSize,
      maxWidth: 150 * _dpr,
    );
    final dot = s.dot ? (JzPinStyle.dotSize + 5) * _dpr : 0.0;
    final moreTp = more > 0
        ? _text('+$more', s.foreground, 11, weight: FontWeight.w800)
        : null;
    final moreW = moreTp == null ? 0.0 : moreTp.width + 10 * _dpr;
    final moreGap = moreTp == null ? 0.0 : 6 * _dpr;
    final w = tp.width + JzPinStyle.padH * 2 * _dpr + dot + moreGap + moreW;
    final h = JzPinStyle.height * _dpr;
    final rec = ui.PictureRecorder();
    final canvas = Canvas(rec);
    final rect = Rect.fromLTWH(pad, pad, w, h);
    final shape = RRect.fromRectAndRadius(rect, Radius.circular(h / 2));
    _shadow(canvas, shape);
    if (s.ring != null) {
      canvas.drawRRect(shape.inflate(2.5 * _dpr), Paint()..color = s.ring!);
    }
    canvas.drawRRect(shape, Paint()..color = s.background);
    canvas.drawRRect(
      shape.deflate(s.borderWidth * _dpr / 2),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = s.borderWidth * _dpr
        ..color = s.border,
    );
    var x = rect.left + JzPinStyle.padH * _dpr;
    if (s.dot) {
      canvas.drawCircle(
        Offset(x + JzPinStyle.dotSize * _dpr / 2, rect.center.dy),
        JzPinStyle.dotSize * _dpr / 2,
        Paint()..color = JzPinStyle.volt,
      );
      x += dot;
    }
    tp.paint(canvas, Offset(x, rect.center.dy - tp.height / 2));
    if (moreTp != null) {
      final chip = RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: Offset(x + tp.width + moreGap + moreW / 2, rect.center.dy),
          width: moreW,
          height: 18 * _dpr,
        ),
        Radius.circular(9 * _dpr),
      );
      canvas.drawRRect(chip, Paint()..color = s.moreBackground);
      moreTp.paint(
        canvas,
        chip.center - Offset(moreTp.width / 2, moreTp.height / 2),
      );
    }
    return rec.endRecording().toImage(
      (w + pad * 2).ceil(),
      (h + pad * 2).ceil(),
    );
  }

  static Future<ui.Image> _cluster(String count) {
    final pad = _shadowPad * _dpr;
    final r = 18 * _dpr;
    final size = (r * 2 + pad * 2).ceil();
    final c = Offset(size / 2, size / 2);
    final rec = ui.PictureRecorder();
    final canvas = Canvas(rec);
    final shape = RRect.fromRectAndRadius(
      Rect.fromCircle(center: c, radius: r),
      Radius.circular(r),
    );
    _shadow(canvas, shape);
    canvas.drawCircle(c, r, Paint()..color = JzPinStyle.white);
    canvas.drawCircle(
      c,
      r - 0.5 * _dpr,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1 * _dpr
        ..color = JzPinStyle.hairline,
    );
    final tp = _text(count, JzPinStyle.ink, 14, weight: FontWeight.w800);
    tp.paint(canvas, c - Offset(tp.width / 2, tp.height / 2));
    return rec.endRecording().toImage(size, size);
  }

  static Future<ui.Image> _home() {
    final pad = _shadowPad * _dpr;
    final r = 16 * _dpr;
    final size = (r * 2 + pad * 2).ceil();
    final c = Offset(size / 2, size / 2);
    final rec = ui.PictureRecorder();
    final canvas = Canvas(rec);
    _shadow(
      canvas,
      RRect.fromRectAndRadius(
        Rect.fromCircle(center: c, radius: r),
        Radius.circular(r),
      ),
    );
    canvas.drawCircle(c, r, Paint()..color = JzPinStyle.white);
    canvas.drawCircle(c, r - 2.5 * _dpr, Paint()..color = JzPinStyle.ink);
    const icon = Icons.home_rounded;
    final tp = TextPainter(
      text: TextSpan(
        text: String.fromCharCode(icon.codePoint),
        style: TextStyle(
          fontFamily: icon.fontFamily,
          package: icon.fontPackage,
          fontSize: 17 * _dpr,
          color: JzPinStyle.white,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, c - Offset(tp.width / 2, tp.height / 2));
    return rec.endRecording().toImage(size, size);
  }

  static Future<ui.Image> _me() {
    final r = 7 * _dpr;
    final ring = 3 * _dpr;
    final size = ((r + ring) * 2 + 4 * _dpr).ceil();
    final c = Offset(size / 2, size / 2);
    final rec = ui.PictureRecorder();
    final canvas = Canvas(rec);
    canvas.drawCircle(
      c,
      r + ring + 2 * _dpr,
      Paint()..color = _blue.withValues(alpha: 0.18),
    );
    canvas.drawCircle(c, r + ring, Paint()..color = JzPinStyle.white);
    canvas.drawCircle(c, r, Paint()..color = _blue);
    return rec.endRecording().toImage(size, size);
  }

  /// Circular [logo] with the [label] pill below it. The ring is white, ink
  /// when [selected] or premium — no glow: the pill carries the emphasis.
  static Future<ui.Image> _withLogo(
    ui.Image logo,
    String? label,
    JzMarkerTier tier,
    bool selected,
  ) async {
    final pad = _shadowPad * _dpr;
    final logoD = 40 * _dpr;
    final ring = 2.5 * _dpr;
    final s = JzPinStyle.of(selected: selected, tier: tier);
    final ringColor = selected || tier == JzMarkerTier.premium
        ? JzPinStyle.ink
        : JzPinStyle.white;

    TextPainter? tp;
    var pillW = 0.0, pillH = 0.0;
    if (label != null && label.isNotEmpty) {
      tp = _text(label, s.foreground, 12, maxWidth: 140 * _dpr);
      pillW = tp.width + 18 * _dpr;
      pillH = 24 * _dpr;
    }
    final gap = pillH == 0 ? 0.0 : 4 * _dpr;
    final w = (logoD > pillW ? logoD : pillW) + pad * 2;
    final h = logoD + gap + pillH + pad * 2;

    final rec = ui.PictureRecorder();
    final canvas = Canvas(rec);
    final logoCenter = Offset(w / 2, pad + logoD / 2);
    final logoShape = RRect.fromRectAndRadius(
      Rect.fromCircle(center: logoCenter, radius: logoD / 2),
      Radius.circular(logoD / 2),
    );
    _shadow(canvas, logoShape);
    canvas.drawCircle(logoCenter, logoD / 2, Paint()..color = ringColor);
    canvas.save();
    canvas.clipPath(
      Path()..addOval(
        Rect.fromCircle(center: logoCenter, radius: logoD / 2 - ring),
      ),
    );
    // Cover-fit: take the largest centered square of the source image.
    final side = logo.width < logo.height
        ? logo.width.toDouble()
        : logo.height.toDouble();
    final src = Rect.fromCenter(
      center: Offset(logo.width / 2, logo.height / 2),
      width: side,
      height: side,
    );
    final dst = Rect.fromCircle(center: logoCenter, radius: logoD / 2 - ring);
    canvas.drawImageRect(
      logo,
      src,
      dst,
      Paint()..filterQuality = FilterQuality.medium,
    );
    canvas.restore();

    if (tp != null) {
      final pillRect = Rect.fromLTWH(
        (w - pillW) / 2,
        pad + logoD + gap,
        pillW,
        pillH,
      );
      final shape = RRect.fromRectAndRadius(
        pillRect,
        Radius.circular(pillH / 2),
      );
      _shadow(canvas, shape);
      canvas.drawRRect(shape, Paint()..color = s.background);
      canvas.drawRRect(
        shape.deflate(s.borderWidth * _dpr / 2),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = s.borderWidth * _dpr
          ..color = s.border,
      );
      tp.paint(
        canvas,
        Offset(
          pillRect.center.dx - tp.width / 2,
          pillRect.center.dy - tp.height / 2,
        ),
      );
    }
    return rec.endRecording().toImage(w.round(), h.round());
  }
}

/// The salary pill's look, shared by the Yandex bitmaps and the OSM widgets
/// (and matching the web's `.ypin`): a white pill with ink figures; ink when
/// selected; premium is an ink pill with a volt dot (a volt ring when
/// selected); brand is a white pill with an ink outline.
class JzPinStyle {
  const JzPinStyle._({
    required this.background,
    required this.foreground,
    required this.border,
    required this.borderWidth,
    required this.dot,
    this.ring,
  });

  factory JzPinStyle.of({required bool selected, required JzMarkerTier tier}) {
    final premium = tier == JzMarkerTier.premium;
    final dark = selected || premium;
    return JzPinStyle._(
      background: dark ? ink : white,
      foreground: dark ? white : ink,
      border: dark || tier == JzMarkerTier.brand ? ink : hairline,
      borderWidth: !dark && tier == JzMarkerTier.brand ? 1.5 : 1,
      dot: premium,
      ring: premium && selected ? volt : null,
    );
  }

  static const ink = Color(0xFF0A0A0A);
  static const white = Color(0xFFFFFFFF);
  static const volt = Color(0xFFC7FB00);
  static const hairline = Color(0x1F0A0A0A);

  /// Logical sizes.
  static const height = 30.0;
  static const padH = 11.0;
  static const fontSize = 13.0;
  static const dotSize = 6.0;

  final Color background;
  final Color foreground;
  final Color border;
  final double borderWidth;
  final bool dot;
  final Color? ring;

  /// Behind the "+N" of a fold: a faint tint of the text colour.
  Color get moreBackground => foreground.withValues(alpha: 0.12);
}

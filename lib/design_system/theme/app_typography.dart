import 'package:flutter/material.dart';

/// Type scale. Colors are applied later in `app_theme.dart` via
/// `textTheme.apply(...)`. The UI face is Manrope, bundled as static weights
/// (see pubspec `fonts:`) so it renders offline and in tests, and it covers
/// Latin and Cyrillic, so uz, ru and en all render in the brand face.
/// Archivo is kept for the "yollla" wordmark only.
abstract final class AppTypography {
  static const String fontFamily = 'Manrope';

  /// The wordmark face (Archivo 900), Latin-only by design.
  static const String logoFontFamily = 'Archivo';

  /// QClay-style scale: large display sizes in a light weight with tight
  /// tracking (the figure or headline carries the screen), compact medium
  /// titles, plain regular body.
  static const TextTheme textTheme = TextTheme(
    displayLarge: TextStyle(
      fontSize: 44,
      fontWeight: FontWeight.w300,
      height: 1.05,
      letterSpacing: -1.6,
    ),
    displayMedium: TextStyle(
      fontSize: 34,
      fontWeight: FontWeight.w300,
      height: 1.1,
      letterSpacing: -1.0,
    ),
    displaySmall: TextStyle(
      fontSize: 30,
      fontWeight: FontWeight.w300,
      height: 1.1,
      letterSpacing: -0.8,
    ),
    headlineMedium: TextStyle(
      fontSize: 26,
      fontWeight: FontWeight.w400,
      height: 1.15,
      letterSpacing: -0.6,
    ),
    headlineSmall: TextStyle(
      fontSize: 21,
      fontWeight: FontWeight.w500,
      height: 1.2,
      letterSpacing: -0.3,
    ),
    titleLarge: TextStyle(
      fontSize: 18,
      fontWeight: FontWeight.w500,
      height: 1.3,
      letterSpacing: -0.2,
    ),
    titleMedium: TextStyle(
      fontSize: 16,
      fontWeight: FontWeight.w600,
      height: 1.4,
      letterSpacing: -0.1,
    ),
    titleSmall: TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w600,
      height: 1.4,
    ),
    bodyLarge: TextStyle(
      fontSize: 16,
      fontWeight: FontWeight.w400,
      height: 1.5,
    ),
    bodyMedium: TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w400,
      height: 1.5,
    ),
    bodySmall: TextStyle(
      fontSize: 12,
      fontWeight: FontWeight.w400,
      height: 1.4,
    ),
    labelLarge: TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w600,
      height: 1.2,
    ),
    labelMedium: TextStyle(
      fontSize: 12,
      fontWeight: FontWeight.w500,
      height: 1.2,
    ),
    labelSmall: TextStyle(
      fontSize: 11,
      fontWeight: FontWeight.w500,
      height: 1.2,
      letterSpacing: 0.2,
    ),
  );
}

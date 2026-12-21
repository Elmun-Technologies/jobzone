/// Links for a vacancy imported from a public source (migration 0110).
/// Mirrors `webapp/src/components/jobs/source-cta.tsx`.
library;

final _telegramUser = RegExp(r'^@?([A-Za-z][A-Za-z0-9_]{3,31})$');

/// The employer's Telegram chat from an imported post's @username, or null.
Uri? telegramContactUri(String? contact) {
  final m = _telegramUser.firstMatch((contact ?? '').trim());
  return m == null ? null : Uri.parse('https://t.me/${m.group(1)}');
}

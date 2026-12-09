/// Links for a vacancy imported from a public source (migration 0107).
/// Mirrors `webapp/src/components/jobs/source-cta.tsx`.
library;

final _telegramUser = RegExp(r'^@?([A-Za-z][A-Za-z0-9_]{3,31})$');

/// The employer's Telegram chat from an imported post's @username, or null.
Uri? telegramContactUri(String? contact) {
  final m = _telegramUser.firstMatch((contact ?? '').trim());
  return m == null ? null : Uri.parse('https://t.me/${m.group(1)}');
}

/// The original post, only when it is an http(s) link.
Uri? safeSourceUri(String? url) {
  if (url == null) return null;
  final uri = Uri.tryParse(url.trim());
  if (uri == null || !(uri.scheme == 'https' || uri.scheme == 'http')) {
    return null;
  }
  return uri.host.isEmpty ? null : uri;
}

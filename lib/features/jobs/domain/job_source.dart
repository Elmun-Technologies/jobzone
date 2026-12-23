/// Links for a vacancy imported from a public source (migration 0110).
/// Mirrors `webapp/src/components/jobs/source-cta.tsx`.
library;

import 'job.dart';

final _telegramUser = RegExp(r'^@?([A-Za-z][A-Za-z0-9_]{3,31})$');
final _uzPhone = RegExp(r'^\+998(\d{2})(\d{3})(\d{2})(\d{2})$');

/// The employer's Telegram chat from an imported post's @username, or null.
Uri? telegramContactUri(String? contact) {
  final m = _telegramUser.firstMatch((contact ?? '').trim());
  return m == null ? null : Uri.parse('https://t.me/${m.group(1)}');
}

/// The dialer link for a phone shown on a listing, or null when there is no
/// number in it. Imported adverts write numbers freely ("90 123-45-67",
/// "998901234567", two at once), so the first one is read and completed.
Uri? phoneContactUri(String? phone) {
  final first = (phone ?? '').split(RegExp(r'[,;/\n]')).first.trim();
  var digits = first.replaceAll(RegExp(r'[^0-9]'), '');
  // Short numbers of taxis and call centers (1221) are dialed as they are.
  if (digits.length < 3) return null;
  if (digits.length == 9) digits = '998$digits';
  final uzbek = digits.length == 12 && digits.startsWith('998');
  final international = uzbek || first.startsWith('+');
  return Uri(scheme: 'tel', path: international ? '+$digits' : digits);
}

/// "+998901234567" as people read it: "+998 90 123 45 67". Other numbers are
/// left as they are.
String readablePhone(Uri tel) {
  final m = _uzPhone.firstMatch(tel.path);
  if (m == null) return tel.path;
  return '+998 ${m.group(1)} ${m.group(2)} ${m.group(3)} ${m.group(4)}';
}

/// How to reach the employer of an imported vacancy, which takes no
/// applications. Both are null for an ordinary vacancy.
({Uri? phone, Uri? telegram}) importedJobContacts(Job job) => (
  phone: job.isImported && job.showPhoneOnListing
      ? phoneContactUri(job.contactPhone)
      : null,
  telegram: job.isImported ? telegramContactUri(job.sourceContact) : null,
);

bool hasImportedContact(Job job) {
  final contacts = importedJobContacts(job);
  return contacts.phone != null || contacts.telegram != null;
}

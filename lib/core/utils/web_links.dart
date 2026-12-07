import '../config/env.dart';

/// The web's locale segments (`webapp/src/i18n/routing.ts`).
const _webLocales = {'uz', 'ru', 'en'};

/// The public web page of a vacancy, in the language the app is showing, so
/// a link someone copies in Russian opens the Russian page. Anything the web
/// has no page for falls back to Uzbek, the web's default.
String jobWebUrl(String jobId, String languageCode) {
  final locale = _webLocales.contains(languageCode) ? languageCode : 'uz';
  return '${Env.webBaseUrl}/$locale/jobs/$jobId';
}

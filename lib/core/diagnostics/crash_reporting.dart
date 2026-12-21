import 'package:sentry_flutter/sentry_flutter.dart';

/// Use crash reporting only. Native crash envelopes bypass Dart's beforeSend,
/// so the mobile SDK must not produce those separately.
void configurePrivateCrashReporting(SentryFlutterOptions options) {
  options
    ..sendDefaultPii = false
    ..enableAutoSessionTracking = false
    ..reportPackages = false
    ..enableScopeSync = false
    ..enableNdkScopeSync = false
    ..anrEnabled = false
    ..enableNativeCrashHandling = false
    ..enableAppHangTracking = false
    ..enableWatchdogTerminationTracking = false
    ..enableAutoPerformanceTracing = false
    ..enableUserInteractionTracing = false
    ..enableUserInteractionBreadcrumbs = false
    ..enableAutoNativeBreadcrumbs = false
    ..maxBreadcrumbs = 0
    ..attachScreenshot = false
    ..beforeSend = (event, _) => privateCrashEvent(event);
}

// Keep code locations, never URLs or absolute paths containing user names.
final _dartFile = RegExp(
  r'^(?:package:)?(?:[a-zA-Z_][\w-]*/)*[a-zA-Z_]\w*\.dart$',
);
final _errorType = RegExp(r'^[a-zA-Z_]\w{0,70}(?:Error|Exception)$');

/// Build an allowlisted event from scratch. Auth and backend errors can
/// contain form fields, SQL details or signed URLs, even in nested contexts.
SentryEvent? privateCrashEvent(SentryEvent source) {
  final errors = source.exceptions;
  if (errors == null || errors.isEmpty) return null;

  SentryException sanitize(SentryException error) {
    final frames = [
      for (final frame
          in error.stackTrace?.frames ?? const <SentryStackFrame>[])
        if (_dartFile.hasMatch(frame.fileName ?? ''))
          SentryStackFrame(
            fileName: frame.fileName,
            lineNo: frame.lineNo,
            colNo: frame.colNo,
            inApp: frame.inApp,
          ),
    ];
    return SentryException(
      type: _errorType.hasMatch(error.type ?? '') ? error.type : 'Exception',
      value: '[redacted]',
      stackTrace: frames.isEmpty ? null : SentryStackTrace(frames: frames),
    );
  }

  return SentryEvent(
    eventId: source.eventId,
    timestamp: source.timestamp,
    release: source.release,
    environment: source.environment,
    platform: source.platform,
    level: source.level,
    exceptions: errors.map(sanitize).toList(),
  );
}

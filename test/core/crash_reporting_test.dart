import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/diagnostics/crash_reporting.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

void main() {
  test('only code locations and crash classification survive sanitizing', () {
    const private = 'example-user@example.invalid';
    final original = SentryEvent(
      user: SentryUser(email: private),
      transaction: '/search?query=$private',
      request: SentryRequest(url: 'https://example.invalid/$private'),
      message: SentryMessage(private),
      tags: {'user': private},
      breadcrumbs: [Breadcrumb(message: private)],
      exceptions: [
        SentryException(
          type: 'FormatException',
          value: private,
          stackTrace: SentryStackTrace(
            frames: [
              SentryStackFrame(
                fileName: 'package:jobzone/foo.dart',
                lineNo: 9,
                contextLine: private,
                vars: {'name': private},
              ),
              SentryStackFrame(
                fileName: '/home/$private/secrets.dart',
                function: private,
              ),
            ],
          ),
        ),
        SentryException(type: private, value: private),
      ],
    );
    final safe = privateCrashEvent(original)!;
    expect(jsonEncode(safe.toJson()), isNot(contains(private)));
    expect(safe.user, isNull);
    expect(safe.request, isNull);
    expect(safe.exceptions!.first.type, 'FormatException');
    expect(safe.exceptions!.first.stackTrace!.frames.single.lineNo, 9);
    expect(
      privateCrashEvent(SentryEvent(message: SentryMessage(private))),
      isNull,
    );
  });

  test(
    'capture excludes sessions, native envelopes, screenshots and traces',
    () {
      final options = SentryFlutterOptions();
      configurePrivateCrashReporting(options);
      expect(options.sendDefaultPii, isFalse);
      expect(options.enableNativeCrashHandling, isFalse);
      expect(options.enableAutoSessionTracking, isFalse);
      expect(options.attachScreenshot, isFalse);
      expect(options.enableAutoPerformanceTracing, isFalse);
      expect(options.tracesSampleRate, isNull);
      expect(options.maxBreadcrumbs, 0);
      expect(options.beforeSend, isNotNull);
    },
  );
}

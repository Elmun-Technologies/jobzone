import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/profile/data/resume_ai_repository.dart';
import 'package:jobzone/features/profile/presentation/edit/resume_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

void main() {
  test('parsing requires a fresh opt-in, even in demo mode', () async {
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final repository = container.read(resumeAiRepositoryProvider);
    expect(
      await repository.parseResume(
        bytes: Uint8List.fromList('%PDF-1.6'.codeUnits),
        mimeType: 'application/pdf',
        consented: false,
      ),
      isNull,
    );
  });

  testWidgets('keeping the file does not consent to AI parsing', (
    tester,
  ) async {
    final choices = <bool>[];
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        locale: const Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async =>
                  choices.add(await showResumeAiConsent(context)),
              child: const Text('Upload complete'),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    for (final choice in ['Keep file only', 'Send PDF to Claude']) {
      await tester.tap(find.text('Upload complete'));
      await tester.pumpAndSettle();
      expect(find.textContaining('entire PDF'), findsOneWidget);
      await tester.tap(find.text(choice));
      await tester.pumpAndSettle();
    }
    expect(choices, [false, true]);
  });
}

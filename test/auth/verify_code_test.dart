import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/auth/data/auth_repository_impl.dart';
import 'package:jobzone/features/auth/domain/auth_repository.dart';
import 'package:jobzone/features/auth/presentation/pages/verify_code_page.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

class _Emails implements AuthRepository {
  int count = 0;

  @override
  Future<void> resendSignupOtp(String email) async => count++;

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError();
}

void main() {
  testWidgets('a new email code cannot be asked for right away', (
    tester,
  ) async {
    final repo = _Emails();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [authRepositoryProvider.overrideWithValue(repo)],
        child: MaterialApp(
          theme: AppTheme.light(),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const VerifyCodePage(
            args: VerifyCodeArgs(
              email: 'a@example.com',
              purpose: OtpPurpose.signup,
            ),
          ),
        ),
      ),
    );

    final button = find.byType(TextButton);
    expect(tester.widget<TextButton>(button).onPressed, isNull);
    await tester.tap(button);
    await tester.pump();
    expect(repo.count, 0);
  });

  test('the name Apple gives is kept only when there is one', () {
    expect(appleFullName('Aziza', 'Karimova'), 'Aziza Karimova');
    expect(appleFullName('Aziza', null), 'Aziza');
    expect(appleFullName('', '  '), isNull);
    expect(appleFullName(null, null), isNull);
  });
}

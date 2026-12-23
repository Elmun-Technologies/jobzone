import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/auth/application/auth_methods_provider.dart';
import 'package:jobzone/features/auth/data/auth_repository_impl.dart';
import 'package:jobzone/features/auth/domain/auth_failure.dart';
import 'package:jobzone/features/auth/domain/auth_methods.dart';
import 'package:jobzone/features/auth/domain/auth_repository.dart';
import 'package:jobzone/features/auth/presentation/widgets/auth_social_row.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

class _Apple implements AuthRepository {
  _Apple(this.failure);
  final AuthFailure failure;
  int calls = 0;

  @override
  Future<void> signInWithApple() async {
    calls++;
    throw failure;
  }

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError();
}

void main() {
  Future<void> show(
    WidgetTester tester,
    _Apple repo,
    ThemeData theme, {
    AuthMethods methods = AuthMethods.all,
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(repo),
          authMethodsProvider.overrideWith((ref) => methods),
        ],
        child: MaterialApp(
          theme: theme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const Scaffold(body: AuthSocialRow(label: 'or')),
        ),
      ),
    );
    await tester.pump();
  }

  Future<_Apple> tapApple(WidgetTester tester, AuthFailure failure) async {
    final repo = _Apple(failure);
    await show(tester, repo, AppTheme.light());
    await tester.tap(find.byIcon(Icons.apple));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    return repo;
  }

  final ios = TargetPlatformVariant.only(TargetPlatform.iOS);

  for (final (name, theme) in [
    ('light', AppTheme.light()),
    ('dark', AppTheme.dark()),
  ]) {
    testWidgets('the Apple mark stands out on the $name theme', (tester) async {
      await show(tester, _Apple(const NetworkAuthFailure()), theme);
      final mark = tester.widget<Icon>(find.byIcon(Icons.apple)).color!;
      final lights = [
        mark.computeLuminance(),
        theme.scaffoldBackgroundColor.computeLuminance(),
      ]..sort();
      // WCAG's 3:1 for graphics that carry meaning.
      expect((lights[1] + 0.05) / (lights[0] + 0.05), greaterThan(3));
      expect(find.bySemanticsLabel('Apple'), findsOneWidget);
    }, variant: ios);
  }

  testWidgets('a method the backend has off is not offered', (tester) async {
    await show(
      tester,
      _Apple(const NetworkAuthFailure()),
      AppTheme.light(),
      methods: AuthMethods.fromSettings(const {
        'external': {'google': false, 'apple': false, 'phone': true},
      }),
    );
    expect(find.text('G'), findsNothing);
    expect(find.byIcon(Icons.apple), findsNothing);
    expect(find.byIcon(Icons.send_rounded), findsOneWidget);
    expect(find.text('or'), findsOneWidget);
  }, variant: ios);

  test('an unreadable settings answer keeps every method', () {
    for (final body in [
      null,
      'x',
      <String, Object?>{},
      {'external': <String, Object?>{}},
    ]) {
      final methods = AuthMethods.fromSettings(body);
      final shown = [methods.google, methods.apple, methods.phone];
      expect(shown, everyElement(isTrue));
    }
  });

  testWidgets('closing the Apple sheet shows no error', (tester) async {
    final repo = await tapApple(tester, const CancelledAuthFailure());
    expect(repo.calls, 1);
    expect(find.byType(SnackBar), findsNothing);
  }, variant: ios);

  testWidgets('a real Apple failure is still shown', (tester) async {
    await tapApple(tester, const NetworkAuthFailure());
    expect(find.byType(SnackBar), findsOneWidget);
  }, variant: ios);
}

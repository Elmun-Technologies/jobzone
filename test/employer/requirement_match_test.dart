import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/employer/domain/requirement_match.dart';
import 'package:jobzone/features/employer/presentation/applicants/widgets/requirement_match_card.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';

RequirementMatch _match({
  num? desired = 5000000,
  String desiredCurrency = 'UZS',
  Map<String, String> langs = const {'uz': 'native', 'ru': 'none'},
}) => requirementMatch(
  jobSkills: const ['Forklift', 'Excel '],
  jobLanguageCodes: const ['ru', 'uz'],
  salaryMin: 4000000,
  salaryMax: 6000000,
  currency: 'UZS',
  candidateSkills: const ['forklift'],
  candidateLanguages: langs,
  desiredPayMin: desired,
  desiredPayCurrency: desiredCurrency,
);

void main() {
  test('only requirements the vacancy sets are compared', () {
    final m = requirementMatch(
      jobSkills: const [],
      jobLanguageCodes: const [],
      salaryMin: null,
      salaryMax: null,
      currency: 'UZS',
      candidateSkills: const ['x'],
      candidateLanguages: const {'uz': 'native'},
      desiredPayMin: 1,
      desiredPayCurrency: 'UZS',
    );
    expect(m.total, 0);
  });

  test('same rule as the web: skills, languages, pay', () {
    final m = _match();
    expect(m.rows.map((r) => r.key), [
      MatchKey.skills,
      MatchKey.languages,
      MatchKey.pay,
    ]);
    expect((m.rows[0].have, m.rows[0].need, m.rows[0].met), (1, 2, false));
    expect(m.rows[1].missing, ['ru']);
    expect(m.rows[2].met, isTrue);
    expect((m.met, m.total), (1, 3));
  });

  test('pay above the offer fails; another currency is not compared', () {
    expect(_match(desired: 7000000).rows.last.met, isFalse);
    expect(
      _match(desiredCurrency: 'USD').rows.map((r) => r.key),
      isNot(contains(MatchKey.pay)),
    );
  });

  testWidgets('the card shows the score and each row', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        locale: const Locale('en'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(
          body: SingleChildScrollView(
            child: RequirementMatchView(match: _match()),
          ),
        ),
      ),
    );
    expect(find.text('Match with your requirements'), findsOneWidget);
    expect(find.text('1 / 3'), findsOneWidget);
    expect(find.text('Has 1 of the 2 required'), findsOneWidget);
    expect(find.text('Speaks 1 of the 2 required · RU'), findsOneWidget);
    expect(
      find.text("Expects 5 000 000 so'm — within your offer (6 000 000 so'm)"),
      findsOneWidget,
    );
  });
}

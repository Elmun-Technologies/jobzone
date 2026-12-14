import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/app/router/routes.dart';
import 'package:jobzone/features/notifications/domain/notification.dart';
import 'package:jobzone/features/notifications/presentation/notification_display.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:jobzone/shared/enums/enums.dart';

AppNotification _n(NotificationType type, Map<String, dynamic> data) =>
    AppNotification(
      id: 'n1',
      type: type,
      title: 't',
      createdAt: DateTime(2026, 1, 1),
      data: data,
    );

/// Which titles are the server's own content and which the client localizes.
/// notificationTitle() needs a BuildContext for the localized half, so the
/// decision itself is tested here and the widget just applies it.
void _titleGroup() {
  group('usesStoredTitle', () {
    test('a job match keeps the name the server stored', () {
      // run_saved_search_alerts() (0036) stores the vacancy's own title and
      // invite_candidate() (0050) stores "Ish taklifi". Replacing either with
      // the generic label left the seeker with a company and a city but no
      // idea what the job was.
      expect(usesStoredTitle(NotificationType.jobMatch, 'Payvandchi'), isTrue);
      expect(usesStoredTitle(NotificationType.jobMatch, 'Ish taklifi'), isTrue);
    });

    test('a job match with no title falls back to the generic label', () {
      expect(usesStoredTitle(NotificationType.jobMatch, ''), isFalse);
      expect(usesStoredTitle(NotificationType.jobMatch, '   '), isFalse);
    });

    test('the trigger-written types are always localized', () {
      // 0005 writes the literal English 'Application update' / 'New message'.
      expect(
        usesStoredTitle(
          NotificationType.applicationUpdate,
          'Application update',
        ),
        isFalse,
      );
      expect(usesStoredTitle(NotificationType.message, 'New message'), isFalse);
    });

    test('admin copy is shown exactly as written', () {
      expect(usesStoredTitle(NotificationType.system, 'Texnik ishlar'), isTrue);
      expect(usesStoredTitle(NotificationType.review, 'Yangi sharh'), isTrue);
    });
  });
}

void main() {
  _titleGroup();

  // The list rows and the in-app toast both route through this, so a
  // regression here breaks two entry points at once.
  group('notificationDestination', () {
    test('job match deep-links to the vacancy', () {
      expect(
        notificationDestination(
          _n(NotificationType.jobMatch, {'job_id': 'j1'}),
        ),
        '/jobs/j1',
      );
    });

    test('message deep-links to the conversation', () {
      expect(
        notificationDestination(
          _n(NotificationType.message, {'conversation_id': 'c1'}),
        ),
        '/chat/c1',
      );
    });

    test('application update deep-links to the application', () {
      expect(
        notificationDestination(
          _n(NotificationType.applicationUpdate, {'application_id': 'a1'}),
        ),
        '/account/my-applications/a1',
      );
    });

    test('informational types have nowhere to go', () {
      expect(notificationDestination(_n(NotificationType.system, {})), isNull);
      expect(notificationDestination(_n(NotificationType.review, {})), isNull);
    });

    test('a malformed payload never yields a broken path', () {
      // Must not produce "/jobs/null" or "/jobs/42".
      expect(
        notificationDestination(_n(NotificationType.jobMatch, {})),
        isNull,
      );
      expect(
        notificationDestination(_n(NotificationType.jobMatch, {'job_id': 42})),
        isNull,
      );
      expect(
        notificationDestination(_n(NotificationType.jobMatch, {'job_id': ''})),
        isNull,
      );
    });
  });

  // 0102: the job's owner hears about every new application.
  group('newApplicant', () {
    final data = {
      'application_id': 'a1',
      'job_id': 'j1',
      'job_title': 'Omborchi',
      'applicant_name': 'Aziz Karimov',
    };

    test('is parsed from the wire and its title is localized', () {
      expect(
        NotificationType.fromWire('new_applicant'),
        NotificationType.newApplicant,
      );
      expect(
        usesStoredTitle(NotificationType.newApplicant, 'Yangi ariza'),
        isFalse,
      );
    });

    test('opens the applicant, else the vacancy, else all applicants', () {
      expect(
        notificationDestination(_n(NotificationType.newApplicant, data)),
        Routes.employerApplicant('a1'),
      );
      expect(
        notificationDestination(
          _n(NotificationType.newApplicant, {'job_id': 'j1'}),
        ),
        Routes.employerJobApplicants('j1'),
      );
      expect(
        notificationDestination(_n(NotificationType.newApplicant, {})),
        Routes.employerApplicants,
      );
    });

    test('carries the parts to rebuild the sentence', () {
      final parts = newApplicantParts(_n(NotificationType.newApplicant, data));
      expect(parts?.name, 'Aziz Karimov');
      expect(parts?.title, 'Omborchi');
      final anonymous = newApplicantParts(
        _n(NotificationType.newApplicant, {...data, 'applicant_name': null}),
      );
      expect(anonymous?.name, isNull);
      expect(
        newApplicantParts(_n(NotificationType.newApplicant, {'job_id': 'j1'})),
        isNull,
      );
      expect(
        newApplicantParts(_n(NotificationType.applicationUpdate, data)),
        isNull,
      );
    });
  });

  // 0125: the AI screening notices are `system` rows marked with `event`.
  group('AI screening notices', () {
    final invite = {
      'event': 'screening_invite',
      'application_id': 'a1',
      'job_id': 'j1',
      'job_title': 'Kassir',
    };
    final strong = {
      'event': 'screening_strong',
      'application_id': 'a1',
      'job_id': 'j1',
      'job_title': 'Kassir',
      'applicant_name': 'Dilnoza',
    };

    test('are told apart from admin-written system rows', () {
      expect(
        screeningEvent(_n(NotificationType.system, invite)),
        ScreeningNotice.invite,
      );
      expect(
        screeningEvent(_n(NotificationType.system, strong)),
        ScreeningNotice.strong,
      );
      expect(screeningEvent(_n(NotificationType.system, {})), isNull);
      expect(
        screeningEvent(_n(NotificationType.system, {'event': 'job_closed'})),
        isNull,
      );
      // The mark means nothing on another type.
      expect(screeningEvent(_n(NotificationType.review, invite)), isNull);
    });

    test('an invitation opens the candidate’s screening', () {
      expect(
        notificationDestination(_n(NotificationType.system, invite)),
        Routes.applicationScreening('a1'),
      );
      expect(
        notificationDestination(
          _n(NotificationType.system, {'event': 'screening_invite'}),
        ),
        Routes.accountApplications,
      );
    });

    test('a strong candidate opens the scorecard, else the ranking', () {
      expect(
        notificationDestination(_n(NotificationType.system, strong)),
        Routes.employerScreeningDetail('j1', 'a1'),
      );
      expect(
        notificationDestination(
          _n(NotificationType.system, {
            'event': 'screening_strong',
            'job_id': 'j1',
          }),
        ),
        Routes.employerJobScreening('j1'),
      );
      expect(
        notificationDestination(
          _n(NotificationType.system, {'event': 'screening_strong'}),
        ),
        Routes.employerApplicants,
      );
    });

    testWidgets('are written in the reader’s language, not the stored one', (
      tester,
    ) async {
      Future<(String, String?)> render(
        String locale,
        Map<String, dynamic> data,
      ) async {
        late (String, String?) out;
        await tester.pumpWidget(
          MaterialApp(
            locale: Locale(locale),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: Builder(
              builder: (context) {
                // The trigger's own Uzbek title and sentence.
                final n = AppNotification(
                  id: 'n1',
                  type: NotificationType.system,
                  title: 'Saralash bosqichi',
                  body: 'Oʻzbekcha saqlangan matn',
                  createdAt: DateTime(2026, 1, 1),
                  data: data,
                );
                out = (
                  notificationTitle(context, n),
                  notificationBody(context, n),
                );
                return const SizedBox.shrink();
              },
            ),
          ),
        );
        await tester.pump();
        return out;
      }

      expect(await render('ru', invite), (
        'Этап отбора',
        'Пройдите короткий тест и собеседование по вакансии «Kassir».',
      ));
      expect(await render('en', strong), (
        'Strong candidate',
        'Dilnoza passed the screening for “Kassir” with a high result.',
      ));
      // Without the parts, the plain sentence; never a blank or "null".
      expect(await render('uz', {'event': 'screening_invite'}), (
        'Saralash bosqichi',
        'Arizangiz boʻyicha qisqa test va suhbatdan oʻting.',
      ));
      expect(
        (await render('uz', {
          'event': 'screening_strong',
          'job_title': 'Kassir',
        })).$2,
        '«Kassir» vakansiyasida nomzod saralashdan yuqori natija bilan oʻtdi.',
      );
      // An ordinary system row keeps what the admin wrote.
      expect(await render('ru', {}), (
        'Saralash bosqichi',
        'Oʻzbekcha saqlangan matn',
      ));
    });
  });

  group('notificationIcon', () {
    test('every type maps to an icon', () {
      for (final type in NotificationType.values) {
        expect(notificationIcon(type), isNotNull);
      }
    });
  });
}

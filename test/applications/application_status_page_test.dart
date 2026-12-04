import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/applications/data/applications_repository.dart';
import 'package:jobzone/features/applications/domain/application.dart';
import 'package:jobzone/features/applications/presentation/application_status_page.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:jobzone/shared/enums/enums.dart';

class _FakeRepository implements ApplicationsRepository {
  _FakeRepository(this.application);
  final Application application;
  int detailReads = 0;
  int withdrawals = 0;
  bool failDetail = false;
  bool failWithdrawal = false;
  bool failList = false;
  bool failDetailOnWithdraw = false;

  @override
  Future<Application?> byId(String id) async {
    detailReads++;
    if (failDetail) throw StateError('offline');
    return application;
  }

  @override
  Future<List<Application>> myApplications() async {
    if (failList) throw StateError('offline');
    return [application];
  }

  @override
  Future<void> withdraw(String applicationId) async {
    if (failWithdrawal) throw StateError('offline');
    withdrawals++;
    // Exercise the successful write + failed list-refresh path too.
    failList = true;
    if (failDetailOnWithdraw) failDetail = true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  final app = Application(
    id: 'app',
    job: const Job(id: 'job', title: 'Engineer', companyId: 'c', companyName: 'Company'),
    status: ApplicationStatus.submitted,
    appliedAt: DateTime(2026, 1, 1),
  );

  Widget host(_FakeRepository repo, {Application? application, String? id}) =>
      ProviderScope(
        overrides: [applicationsRepositoryProvider.overrideWithValue(repo)],
        child: MaterialApp(
          theme: AppTheme.light(),
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: ApplicationStatusPage(application: application, applicationId: id),
        ),
      );

  testWidgets('detail read errors show retry instead of an empty state', (tester) async {
    final repo = _FakeRepository(app)..failDetail = true;
    await tester.pumpWidget(host(repo, id: app.id));
    await tester.pumpAndSettle();
    expect(find.text('Something went wrong. Please try again.'), findsOneWidget);
    expect(find.text('No applications yet'), findsNothing);
    repo.failDetail = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text('Engineer'), findsOneWidget);
    expect(repo.detailReads, 2);
  });

  testWidgets('withdrawal updates a direct snapshot even when refresh fails', (tester) async {
    final repo = _FakeRepository(app);
    await tester.pumpWidget(host(repo, application: app));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Withdraw Application'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Withdraw Application').last);
    await tester.pumpAndSettle();
    expect(repo.withdrawals, 1);
    expect(find.text('Withdrawn'), findsOneWidget);
    expect(find.text('Withdraw Application'), findsNothing);
  });

  testWidgets('deep-linked withdrawal stays visible if the detail refresh fails', (tester) async {
    final repo = _FakeRepository(app)..failDetailOnWithdraw = true;
    await tester.pumpWidget(host(repo, id: app.id));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Withdraw Application'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Withdraw Application').last);
    await tester.pumpAndSettle();
    expect(repo.withdrawals, 1);
    expect(find.text('Withdrawn'), findsOneWidget);
    expect(find.text('No applications yet'), findsNothing);
  });

  testWidgets('a failed withdrawal leaves the original status and action', (tester) async {
    final repo = _FakeRepository(app)..failWithdrawal = true;
    await tester.pumpWidget(host(repo, application: app));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Withdraw Application'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Withdraw Application').last);
    await tester.pumpAndSettle();
    expect(repo.withdrawals, 0);
    expect(find.text('Withdrawn'), findsNothing);
    expect(find.text('Withdraw Application'), findsOneWidget);
  });
}

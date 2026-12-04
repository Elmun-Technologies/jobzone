import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/applications/application/applications_controller.dart';
import 'package:jobzone/features/applications/data/applications_repository.dart';
import 'package:jobzone/features/applications/domain/application.dart';
import 'package:jobzone/features/jobs/data/mock_jobs.dart';
import 'package:jobzone/features/jobs/domain/job.dart';

class _FakeApplicationsRepository implements ApplicationsRepository {
  bool failRefresh = false;
  bool failWrite = false;
  int writes = 0;

  @override
  Future<List<Application>> myApplications() async {
    if (failRefresh) throw StateError('read failed');
    return [];
  }

  @override
  Future<void> apply({
    required Job job,
    String? coverLetter,
    Map<String, dynamic>? answers,
    String? resumeId,
  }) async {
    if (failWrite) throw StateError('write failed');
    writes++;
    failRefresh = true;
  }

  @override
  Future<void> withdraw(String applicationId) async {
    if (failWrite) throw StateError('write failed');
    writes++;
    failRefresh = true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('successful apply remains successful when subsequent list refresh fails', () async {
    final repo = _FakeApplicationsRepository();
    final container = ProviderContainer(overrides: [
      applicationsRepositoryProvider.overrideWithValue(repo),
    ]);
    addTearDown(container.dispose);
    await container.read(applicationsControllerProvider.future);

    await expectLater(
      container.read(applicationsControllerProvider.notifier).apply(job: mockJobs.first),
      completes,
    );
    expect(repo.writes, 1);
    expect(container.read(applicationsControllerProvider).hasError, isTrue);
  });

  test('successful withdrawal remains successful when refresh fails', () async {
    final repo = _FakeApplicationsRepository();
    final container = ProviderContainer(overrides: [
      applicationsRepositoryProvider.overrideWithValue(repo),
    ]);
    addTearDown(container.dispose);
    await container.read(applicationsControllerProvider.future);

    await expectLater(
      container.read(applicationsControllerProvider.notifier).withdraw('application'),
      completes,
    );
    expect(repo.writes, 1);
    expect(container.read(applicationsControllerProvider).hasError, isTrue);
  });

  test('a failed write is still propagated', () async {
    final repo = _FakeApplicationsRepository()..failWrite = true;
    final container = ProviderContainer(overrides: [
      applicationsRepositoryProvider.overrideWithValue(repo),
    ]);
    addTearDown(container.dispose);
    await container.read(applicationsControllerProvider.future);

    await expectLater(
      container.read(applicationsControllerProvider.notifier).apply(job: mockJobs.first),
      throwsStateError,
    );
    expect(repo.writes, 0);
  });
}

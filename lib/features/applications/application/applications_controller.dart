import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/feedback/app_feedback.dart';
import '../../feed/application/for_you_providers.dart';
import '../../feed/domain/for_you.dart';
import '../../jobs/domain/job.dart';
import '../data/applications_repository.dart';
import '../domain/application.dart';

/// The current user's applications (most recent first).
class ApplicationsController extends AsyncNotifier<List<Application>> {
  @override
  Future<List<Application>> build() =>
      ref.read(applicationsRepositoryProvider).myApplications();

  Future<void> apply({
    required Job job,
    String? coverLetter,
    Map<String, dynamic>? answers,
    String? resumeId,
  }) async {
    final scope = ref;
    await scope
        .read(applicationsRepositoryProvider)
        .apply(
          job: job,
          coverLetter: coverLetter,
          answers: answers,
          resumeId: resumeId,
        );
    if (!scope.mounted) return;
    // The app's main success moment: a haptic and the Yolla chime.
    AppFeedback.confirmed();
    // The strongest "more like this" signal for the personal feed.
    ref.read(interestsProvider.notifier).record(job.categoryName, ForYou.apply);
    // A refresh failure must not turn a successful write into a reported
    // failure. The provider retains its error state for the list to surface.
    ref.invalidateSelf();
    try {
      await future;
    } catch (_) {
      // The write already succeeded; the list can be retried separately.
    }
  }

  Future<void> withdraw(String applicationId) async {
    await ref.read(applicationsRepositoryProvider).withdraw(applicationId);
    // A refresh failure must not turn a successful write into a reported
    // failure. The provider retains its error state for the list to surface.
    ref.invalidateSelf();
    try {
      await future;
    } catch (_) {
      // The write already succeeded; the list can be retried separately.
    }
  }
}

/// Index the list once per refresh, not once per visible job card. The
/// repository returns the newest application first.
final _applicationsByJob = Provider.autoDispose<Map<String, Application>>((
  ref,
) {
  final applications = ref.watch(
    applicationsControllerProvider.select((a) => a.value),
  );
  return {
    for (final app in applications?.reversed ?? const <Application>[])
      app.job.id: app,
  };
});

final applicationForJobProvider = Provider.autoDispose
    .family<Application?, String>(
      (ref, jobId) =>
          ref.watch(_applicationsByJob.select((index) => index[jobId])),
    );

final hasAppliedProvider = Provider.autoDispose.family<bool, String>(
  (ref, jobId) => ref.watch(applicationForJobProvider(jobId)) != null,
);

final applicationsControllerProvider =
    AsyncNotifierProvider<ApplicationsController, List<Application>>(
      ApplicationsController.new,
    );

/// Status timeline for a single application, oldest first. Disposed when the
/// page closes, so reopening it after the employer moved the application
/// reads the new step instead of a cached list.
final statusHistoryProvider = FutureProvider.autoDispose
    .family<List<StatusEvent>, String>(
      (ref, id) => ref.read(applicationsRepositoryProvider).statusHistory(id),
    );

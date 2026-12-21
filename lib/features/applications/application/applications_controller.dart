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

/// Whether the current user has already applied to [jobId] — drives the
/// job-details Apply button's disabled "Applied" state.
final hasAppliedProvider = Provider.family<bool, String>((ref, jobId) {
  final apps = ref.watch(applicationsControllerProvider).value;
  return apps?.any((a) => a.job.id == jobId) ?? false;
});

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

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../geo/application/local_area_controller.dart';
import '../data/jobs_repository_impl.dart';
import '../domain/job.dart';
import 'bookmarks_controller.dart';
import 'dismissed_controller.dart';

final suggestedJobsProvider = FutureProvider<List<Job>>(
  (ref) => ref
      .watch(jobsRepositoryProvider)
      .suggested(area: ref.watch(localAreaProvider)),
);

final recentJobsProvider = FutureProvider<List<Job>>(
  (ref) => ref
      .watch(jobsRepositoryProvider)
      .recent(area: ref.watch(localAreaProvider)),
);

/// Jobs matched to the signed-in seeker's résumé (shared `recommended_jobs`
/// RPC). Backs the "Recommended for you" home section.
final recommendedJobsProvider = FutureProvider<List<Job>>(
  (ref) => ref
      .watch(jobsRepositoryProvider)
      .recommended(area: ref.watch(localAreaProvider)),
);

final jobByIdProvider = FutureProvider.family<Job?, String>(
  (ref, id) => ref.watch(jobsRepositoryProvider).byId(id),
);

/// Jobs the user has bookmarked (re-resolves when the bookmark set changes).
/// Keeps the ones that have since closed — see [JobsRepository.bookmarkedByIds].
final bookmarkedJobsProvider = FutureProvider<List<Job>>((ref) async {
  final ids = await ref.watch(bookmarksControllerProvider.future);
  return ref.watch(jobsRepositoryProvider).bookmarkedByIds(ids);
});

/// Jobs the user archived ("not interested" — excluded from every feed).
/// Archiving was previously a one-way door: the card carrying the "tap to
/// restore" toggle was exactly the card that had just been hidden. This is
/// the surface that shows them again, re-resolving as the archived set
/// changes so a restored job drops out of the list right away.
final archivedJobsProvider = FutureProvider<List<Job>>((ref) async {
  final ids = await ref.watch(dismissedControllerProvider.future);
  return ref.watch(jobsRepositoryProvider).byIds(ids);
});

/// Open jobs posted by a given company (Company Details → Open Jobs tab).
final companyJobsProvider = FutureProvider.family<List<Job>, String>(
  (ref, companyId) => ref
      .watch(jobsRepositoryProvider)
      .byCompany(companyId, area: ref.watch(localAreaProvider)),
);

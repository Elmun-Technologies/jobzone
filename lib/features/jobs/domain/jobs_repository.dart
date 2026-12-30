import '../../geo/domain/local_area.dart';
import 'feed_slice.dart';
import 'job.dart';

abstract interface class JobsRepository {
  Future<List<Job>> suggested({int limit, LocalArea? area});
  Future<List<Job>> recent({int limit, LocalArea? area});

  /// Open jobs from a random place in the feed, a new one on every call.
  Future<List<Job>> sample(FeedSlice slice);

  /// Open jobs matched to the signed-in seeker's résumé, ranked by the shared
  /// recommendation RPC. [area] prioritizes local matches before the cap.
  Future<List<Job>> recommended({int limit, LocalArea? area});

  /// One page of open jobs for infinite-scroll lists. [offset] is zero-based;
  /// [limit] is the page size. Returns fewer than [limit] items on the last page.
  Future<List<Job>> jobsPage({
    required int offset,
    required int limit,
    bool recentFirst = true,
    LocalArea? area,
  });

  Future<Job?> byId(String id);
  Future<List<Job>> byIds(Iterable<String> ids);

  /// Like [byIds], but keeps vacancies that have since been closed.
  ///
  /// `job_feed` shows non-owners only `status='open'`, so a saved job that the
  /// employer closes stops resolving and drops out of the list — the bookmark
  /// row is still there, the seeker just never sees it again. The saved list
  /// renders those with a marker instead, exactly as the applications list has
  /// since 0048, so the fallback is only wanted here.
  Future<List<Job>> bookmarkedByIds(Iterable<String> ids);
  Future<List<Job>> byCompany(String companyId, {int limit, LocalArea? area});

  /// Open jobs in a single category (matched by the joined category name), read
  /// straight from the feed so a freshly-posted job appears in its category
  /// immediately — no search reindex required.
  Future<List<Job>> byCategory(
    String categoryName, {
    int limit,
    LocalArea? area,
  });

  /// Open-vacancy counts keyed by category name — backs the "browse by
  /// category" strip. Sourced from the feed for parity with the web app.
  Future<Map<String, int>> categoryCounts();
}

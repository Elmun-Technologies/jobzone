import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/feedback/app_feedback.dart';
import '../../../core/storage/local_cache.dart';
import '../../../core/supabase/supabase_providers.dart';

/// Holds the set of bookmarked job ids (newest-saved first). Backed by the
/// `bookmarks` table when Supabase is configured, otherwise by
/// SharedPreferences (offline mode).
class BookmarksController extends AsyncNotifier<Set<String>> {
  @override
  Future<Set<String>> build() async {
    if (Env.hasSupabase) {
      final client = ref.read(supabaseClientProvider);
      final uid = client.auth.currentUser?.id;
      if (uid == null) return <String>{};
      final rows = await client
          .from('bookmarks')
          .select('job_id')
          .eq('profile_id', uid)
          .order('created_at', ascending: false);
      return rows.map<String>((r) => r['job_id'] as String).toSet();
    }
    final prefs = ref.read(sharedPreferencesProvider);
    return (prefs.getStringList(CacheKeys.bookmarks) ?? const <String>[])
        .toSet();
  }

  bool isBookmarked(String jobId) => state.value?.contains(jobId) ?? false;

  final _pending = <String>{};

  /// The user may tap the same vacancy on different surfaces. Preserve
  /// their explicit intent and only acknowledge a committed change.
  Future<BookmarkResult> setSaved(String jobId, {required bool save}) async {
    if (!_pending.add(jobId)) return BookmarkResult.unchanged;
    final scope = ref;
    try {
      if (state.isLoading) await future;
      if (!scope.mounted) return BookmarkResult.unchanged;
      if (!state.hasValue) {
        scope.invalidateSelf();
        return BookmarkResult.failed;
      }
      if (isBookmarked(jobId) == save) return BookmarkResult.unchanged;

      Set<String> updated(Set<String> previous) {
        return save
            ? <String>{jobId, ...previous}
            : (<String>{...previous}..remove(jobId));
      }

      if (Env.hasSupabase) {
        final client = ref.read(supabaseClientProvider);
        final uid = client.auth.currentUser?.id;
        if (uid == null) return BookmarkResult.failed;
        if (save) {
          await client.from('bookmarks').insert({
            'profile_id': uid,
            'job_id': jobId,
          });
        } else {
          await client
              .from('bookmarks')
              .delete()
              .eq('profile_id', uid)
              .eq('job_id', jobId);
        }
        if (client.auth.currentUser?.id != uid) return BookmarkResult.unchanged;
      } else {
        final prefs = ref.read(sharedPreferencesProvider);
        final stored = await prefs.setStringList(
          CacheKeys.bookmarks,
          updated(
            (prefs.getStringList(CacheKeys.bookmarks) ?? const <String>[])
                .toSet(),
          ).toList(),
        );
        if (!stored) return BookmarkResult.failed;
      }
      if (!scope.mounted) return BookmarkResult.unchanged;
      // Merge with other jobs saved while this request was in flight.
      state = AsyncData(updated(state.requireValue));
      if (save) {
        AppFeedback.saved();
        return BookmarkResult.saved;
      }
      AppFeedback.select();
      return BookmarkResult.removed;
    } catch (_) {
      if (scope.mounted && state.hasError) scope.invalidateSelf();
      return BookmarkResult.failed;
    } finally {
      _pending.remove(jobId);
    }
  }
}

enum BookmarkResult { saved, removed, unchanged, failed }

final bookmarksControllerProvider =
    AsyncNotifierProvider<BookmarksController, Set<String>>(
      BookmarksController.new,
    );

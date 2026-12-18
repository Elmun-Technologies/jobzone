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

  Future<bool> toggle(String jobId) async {
    final previous = <String>{...?state.value};
    if (Env.hasSupabase &&
        ref.read(supabaseClientProvider).auth.currentUser?.id == null) {
      return false;
    }

    final adding = !previous.contains(jobId);
    final next = adding
        ? <String>{jobId, ...previous}
        : <String>{
            for (final id in previous)
              if (id != jobId) id,
          };
    state = AsyncData(next);
    AppFeedback.select();

    try {
      if (Env.hasSupabase) {
        final client = ref.read(supabaseClientProvider);
        final uid = client.auth.currentUser?.id;
        if (uid == null) {
          state = AsyncData(previous);
          return false;
        }
        if (adding) {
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
      } else {
        await ref
            .read(sharedPreferencesProvider)
            .setStringList(CacheKeys.bookmarks, next.toList());
      }
      return true;
    } catch (_) {
      state = AsyncData(previous);
      ref.invalidateSelf();
      return false;
    }
  }
}

final bookmarksControllerProvider =
    AsyncNotifierProvider<BookmarksController, Set<String>>(
      BookmarksController.new,
    );

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/storage/local_cache.dart';
import '../../../core/supabase/supabase_providers.dart';
import 'search_suggestions.dart';

/// Keep history on this device, scoped to the current account. Contact
/// information pasted into the search field should never reappear as a chip.
class RecentSearches extends Notifier<List<String>> {
  late String _key;
  static final _contacts = RegExp(
    r'@|https?://|www\.|t\.me/|(?:\d[\s().+-]*){7}',
    caseSensitive: false,
  );

  @override
  List<String> build() {
    final user = ref.watch(currentUserIdProvider);
    final prefs = ref.read(sharedPreferencesProvider);
    const legacy = CacheKeys.recentSearches;
    // Existing device-wide history has no reliable owner on signed-in builds.
    _key = user == null && !Env.hasSupabase
        ? legacy
        : '$legacy:${user ?? "guest"}';
    if (_key != legacy && prefs.containsKey(legacy)) prefs.remove(legacy);
    final saved = prefs.getStringList(_key) ?? const [];
    final clean = _unique(saved);
    if (!listEquals(clean, saved)) prefs.setStringList(_key, clean);
    return clean;
  }

  List<String> _unique(Iterable<String> items) {
    final seen = <String>{''};
    return items
        .map(searchLabel)
        .where(
          (q) =>
              q.length <= 120 &&
              !_contacts.hasMatch(q) &&
              seen.add(searchKey(q)),
        )
        .take(8)
        .toList();
  }

  void add(String query) => _save(_unique([query, ...state]));
  void remove(String query) => _save(state.where((e) => e != query).toList());
  void clear() => _save(const []);

  void _save(List<String> next) {
    if (listEquals(next, state)) return;
    state = next;
    ref.read(sharedPreferencesProvider).setStringList(_key, next);
  }
}

final recentSearchesProvider = NotifierProvider<RecentSearches, List<String>>(
  RecentSearches.new,
);

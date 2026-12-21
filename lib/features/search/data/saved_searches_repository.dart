import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../subscriptions/domain/subscription_plan.dart';
import '../domain/saved_search.dart';

/// Reads/writes the seeker's saved searches. Live via Supabase (owner-scoped by
/// RLS); offline it keeps an in-memory list so the UI is demoable without a
/// backend.
class SavedSearchesRepository {
  SavedSearchesRepository(this._ref);

  final Ref _ref;
  final List<SavedSearch> _offline = [];
  int _seq = 0;

  bool get _live => Env.hasSupabase;
  SupabaseClient get _client => _ref.read(supabaseClientProvider);

  Future<List<SavedSearch>> list() async {
    if (!_live) return _offline.reversed.toList();
    final uid = _client.auth.currentUser?.id;
    if (uid == null) return const [];
    final rows = await _client
        .from('saved_searches')
        .select()
        .eq('profile_id', uid)
        .order('created_at', ascending: false);
    return rows.map<SavedSearch>((r) => SavedSearch.fromMap(r)).toList();
  }

  Future<void> create({
    required String name,
    String? keywords,
    String? city,
    bool dailyPay = false,
    Map<String, dynamic> filters = const {},
  }) async {
    final trimmedName = name.trim();
    final trimmedKw = keywords?.trim();
    final trimmedCity = city?.trim();
    final literalKw = trimmedKw?.replaceAll(RegExp(r'[%_\\\s]+'), '');
    final cleanKw = (literalKw != null && literalKw.isNotEmpty)
        ? trimmedKw
        : null;
    final cleanCity = (trimmedCity != null && trimmedCity.isNotEmpty)
        ? trimmedCity
        : null;

    if (trimmedName.isEmpty ||
        (cleanKw == null &&
            cleanCity == null &&
            filters.keys.every(
              (k) => const {'near', 'sort', 'currency', 'view'}.contains(k),
            ))) {
      throw ArgumentError('Saved search requires keywords or city');
    }

    if (!_live) {
      _offline.add(
        SavedSearch(
          id: 'local-${_seq++}',
          name: trimmedName,
          keywords: cleanKw,
          city: cleanCity,
          dailyPay: dailyPay,
          filters: filters,
        ),
      );
      return;
    }
    final uid = _client.auth.currentUser?.id;
    if (uid == null) throw StateError('Not authenticated');
    try {
      await _client.from('saved_searches').insert({
        'profile_id': uid,
        'name': trimmedName,
        'keywords': ?cleanKw,
        'city': ?cleanCity,
        if (dailyPay) 'daily_pay': true,
        if (filters.isNotEmpty) 'filters': filters,
      });
    } on PostgrestException catch (e) {
      // The plan's limit (0115): the screen offers the plans.
      throw savedSearchLimitOf(e.message, e.hint) ?? e;
    }
  }

  Future<void> delete(String id) async {
    if (!_live) {
      _offline.removeWhere((s) => s.id == id);
      return;
    }
    final uid = _client.auth.currentUser?.id;
    if (uid == null) throw StateError('Not authenticated');
    await _client
        .from('saved_searches')
        .delete()
        .eq('id', id)
        .eq('profile_id', uid);
  }
}

final savedSearchesRepositoryProvider = Provider<SavedSearchesRepository>(
  (ref) => SavedSearchesRepository(ref),
);

/// The seeker's saved searches as an [AsyncValue], with add/remove mutations.
class SavedSearchesController extends AsyncNotifier<List<SavedSearch>> {
  @override
  Future<List<SavedSearch>> build() =>
      ref.read(savedSearchesRepositoryProvider).list();

  Future<void> add({
    required String name,
    String? keywords,
    String? city,
    bool dailyPay = false,
    Map<String, dynamic> filters = const {},
  }) async {
    await ref
        .read(savedSearchesRepositoryProvider)
        .create(
          name: name,
          keywords: keywords,
          city: city,
          dailyPay: dailyPay,
          filters: filters,
        );
    final updated = await ref.read(savedSearchesRepositoryProvider).list();
    state = AsyncData(updated);
  }

  Future<void> remove(String id) async {
    final previous = state.value;
    if (previous != null) {
      state = AsyncData([
        for (final item in previous)
          if (item.id != id) item,
      ]);
    }
    try {
      await ref.read(savedSearchesRepositoryProvider).delete(id);
    } catch (_) {
      if (previous != null) {
        state = AsyncData(previous);
      }
      rethrow;
    }
  }
}

final savedSearchesControllerProvider =
    AsyncNotifierProvider<SavedSearchesController, List<SavedSearch>>(
      SavedSearchesController.new,
    );

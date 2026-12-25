import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../domain/pay_estimate.dart';

typedef PayEstimateFetch =
    Future<Map<String, PayEstimate>> Function(List<String> ids);

/// Asks for the estimates of all the cards on the screen in one call: each
/// card asks for its own, the questions of one moment go out together.
class PayEstimateRepository {
  PayEstimateRepository(this._fetch);

  /// The most the server answers at once.
  static const maxIds = 60;

  final PayEstimateFetch _fetch;
  final _waiting = <String, Completer<PayEstimate?>>{};
  Timer? _timer;

  Future<PayEstimate?> find(String jobId) {
    final asked = _waiting[jobId];
    if (asked != null) return asked.future;
    final answer = _waiting[jobId] = Completer<PayEstimate?>();
    _timer ??= Timer(const Duration(milliseconds: 40), _ask);
    return answer.future;
  }

  Future<void> _ask() async {
    final ids = _waiting.keys.take(maxIds).toList();
    final asked = {for (final id in ids) id: _waiting.remove(id)!};
    _timer = _waiting.isEmpty ? null : Timer(Duration.zero, _ask);
    var found = const <String, PayEstimate>{};
    try {
      found = await _fetch(ids);
    } catch (_) {
      // The card simply says "negotiable", as before.
    }
    for (final MapEntry(key: id, value: answer) in asked.entries) {
      answer.complete(found[id]);
    }
  }

  void dispose() => _timer?.cancel();
}

final payEstimateRepositoryProvider = Provider<PayEstimateRepository?>((ref) {
  if (!Env.hasSupabase) return null;
  final repo = PayEstimateRepository((ids) async {
    final rows = await ref
        .read(supabaseClientProvider)
        .rpc('job_pay_estimates', params: {'p_ids': ids});
    return {
      if (rows is List)
        for (final row in rows)
          if (row is Map<String, dynamic> && row['job_id'] is String)
            row['job_id'] as String: ?PayEstimate.fromRow(row),
    };
  });
  ref.onDispose(repo.dispose);
  return repo;
});

final payEstimateProvider = FutureProvider.family<PayEstimate?, String>(
  (ref, jobId) async =>
      await ref.watch(payEstimateRepositoryProvider)?.find(jobId),
);

/// Seeker plan features of 0119 on mobile: premium collections, résumé
/// broadcast and the worker verification request. Pure readers of the RPC
/// answers, so they unit-test without a device. Twin of
/// `webapp/src/lib/seeker-plus.ts` (same keys, same rules).
library;

/// The collections, in the order both clients show them
/// (`premium_collection_keys()`).
const List<String> kCollectionKeys = [
  'high_pay',
  'premium_employers',
  'drivers',
  'no_experience',
  'women_friendly',
];

Map<String, dynamic>? _firstRow(Object? data) {
  if (data is List) {
    return data.isEmpty ? null : data.first as Map<String, dynamic>?;
  }
  return data as Map<String, dynamic>?;
}

/// This month's résumé broadcasts (`my_resume_broadcast_quota`): quota null
/// = no limit.
class BroadcastQuota {
  const BroadcastQuota({
    required this.used,
    required this.quota,
    required this.available,
  });

  factory BroadcastQuota.fromRpc(Object? data) {
    final row = _firstRow(data);
    if (row == null) {
      return const BroadcastQuota(used: 0, quota: 0, available: false);
    }
    return BroadcastQuota(
      used: (row['used'] as num?)?.toInt() ?? 0,
      quota: (row['quota'] as num?)?.toInt(),
      available: row['available'] == true,
    );
  }

  final int used;
  final int? quota;
  final bool available;

  /// How many more may go this month (null = no limit).
  int? get left {
    if (!available) return 0;
    final q = quota;
    if (q == null) return null;
    return q - used < 0 ? 0 : q - used;
  }
}

/// What a broadcast came to.
sealed class BroadcastResult {
  const BroadcastResult();
}

class BroadcastSent extends BroadcastResult {
  const BroadcastSent(this.sent);
  final int sent;
}

class BroadcastLimit extends BroadcastResult {
  const BroadcastLimit(this.limit);
  final int limit;
}

class BroadcastLocked extends BroadcastResult {
  const BroadcastLocked();
}

/// The database's refusal of a broadcast, read from its message and hint;
/// null when the error is something else.
BroadcastResult? broadcastRefusalOf(String message, String? hint) {
  if (message.contains('resume_broadcast_limit')) {
    return BroadcastLimit(int.tryParse(hint ?? '') ?? 0);
  }
  if (message.contains('entitlement_required')) return const BroadcastLocked();
  return null;
}

enum VerificationStatus { none, pending, approved, rejected }

/// The caller's verification request (`my_worker_verification`).
class WorkerVerification {
  const WorkerVerification({
    required this.status,
    this.priority = false,
    this.createdAt,
    this.note,
  });

  factory WorkerVerification.fromRpc(Object? data) {
    final row = _firstRow(data);
    final status = VerificationStatus.values.firstWhere(
      (s) => s.name == row?['status'],
      orElse: () => VerificationStatus.none,
    );
    final note = row?['note'];
    return WorkerVerification(
      status: status,
      priority: row?['priority'] == true,
      createdAt: DateTime.tryParse('${row?['created_at']}'),
      note: note is String && note.isNotEmpty ? note : null,
    );
  }

  final VerificationStatus status;
  final bool priority;
  final DateTime? createdAt;
  final String? note;
}

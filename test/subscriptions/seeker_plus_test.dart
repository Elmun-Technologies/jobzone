import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/subscriptions/domain/seeker_plus.dart';

void main() {
  test('keeps the collections in the database order', () {
    // premium_collection_keys() and the web's COLLECTION_KEYS.
    expect(kCollectionKeys, [
      'high_pay',
      'premium_employers',
      'drivers',
      'no_experience',
      'women_friendly',
    ]);
  });

  test('reads the broadcast quota and what is left', () {
    final q = BroadcastQuota.fromRpc([
      {'used': 7, 'quota': 20, 'available': true},
    ]);
    expect(q.left, 13);
    expect(
      BroadcastQuota.fromRpc([
        {'used': 25, 'quota': 20, 'available': true},
      ]).left,
      0,
    );
    // No limit while subscriptions are off.
    expect(
      BroadcastQuota.fromRpc([
        {'used': 3, 'quota': null, 'available': true},
      ]).left,
      isNull,
    );
    // No plan, or nothing read: nothing can go.
    expect(BroadcastQuota.fromRpc(const []).left, 0);
    expect(
      BroadcastQuota.fromRpc([
        {'used': 0, 'quota': null, 'available': false},
      ]).left,
      0,
    );
  });

  test('reads the broadcast refusals', () {
    final limit = broadcastRefusalOf('resume_broadcast_limit', '20');
    expect(limit, isA<BroadcastLimit>());
    expect((limit! as BroadcastLimit).limit, 20);
    expect(
      broadcastRefusalOf('entitlement_required', 'resume_broadcast'),
      isA<BroadcastLocked>(),
    );
    expect(broadcastRefusalOf('not_a_seeker', null), isNull);
  });

  test('reads the verification request', () {
    final v = WorkerVerification.fromRpc([
      {
        'status': 'pending',
        'priority': true,
        'created_at': '2026-12-01T10:00:00Z',
        'note': null,
      },
    ]);
    expect(v.status, VerificationStatus.pending);
    expect(v.priority, isTrue);
    expect(v.createdAt?.toUtc().day, 1);
    expect(
      WorkerVerification.fromRpc([
        {'status': 'rejected', 'note': 'Hujjat oʻqilmadi'},
      ]).note,
      'Hujjat oʻqilmadi',
    );
    expect(
      WorkerVerification.fromRpc([
        {'status': 'weird'},
      ]).status,
      VerificationStatus.none,
    );
    expect(WorkerVerification.fromRpc(null).status, VerificationStatus.none);
  });
}

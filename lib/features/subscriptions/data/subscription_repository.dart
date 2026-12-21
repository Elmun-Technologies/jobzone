import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../jobs/data/jobs_repository_impl.dart';
import '../../jobs/domain/job.dart';
import '../domain/plan_comparison.dart';
import '../domain/seeker_plus.dart';
import '../domain/subscription_plan.dart';

/// Subscriptions (0109, 0114): the price list, the plan the person is on, and
/// the three ways to buy — a gateway order (Payme / Click / card), the Hamyon
/// (employers) and the one free trial. Every price is set by the database
/// (`create_subscription_order` / `buy_subscription` price a promo code
/// themselves), so the app can show a number but never decide one.
///
/// Offline (no Supabase env: the unit-test substrate only) there is nothing to
/// sell — no plans, the switch off.
/// The "My plan" screen's lists: last payments and last periods.
typedef SubscriptionHistory = ({
  List<SubscriptionOrderRow> orders,
  List<SubscriptionPeriodRow> periods,
});

class SubscriptionRepository {
  SubscriptionRepository(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;

  /// Every active plan, free plans included, in the catalog's order.
  Future<List<SubscriptionPlan>> plans() async {
    if (!_live) return const [];
    final rows = await _ref
        .read(supabaseClientProvider)
        .from('subscription_plans')
        .select(
          'code, audience, rank, name, price_uzs, duration_days, trial_days, '
          'entitlements',
        )
        .eq('is_active', true)
        .order('sort_order', ascending: true);
    return (rows as List)
        .map((r) => SubscriptionPlan.fromMap(r as Map<String, dynamic>))
        .toList();
  }

  /// The plan in force now and whether the free trial is unused. Null when
  /// signed out or offline.
  Future<MySubscription?> mine() async {
    if (!_live) return null;
    final client = _ref.read(supabaseClientProvider);
    if (client.auth.currentUser == null) return null;
    final results = await Future.wait<dynamic>([
      client.rpc('my_subscription'),
      client.rpc('my_trial_available'),
    ]);
    final data = results[0];
    final row = data is List
        ? (data.isEmpty ? null : data.first as Map<String, dynamic>)
        : data as Map<String, dynamic>?;
    if (row == null) return null;
    return MySubscription.fromMap(row, trialAvailable: results[1] == true);
  }

  /// Only explicitly published, still usable codes. Missing optional RPCs
  /// on older deployments must not prevent normal catalog or checkout use.
  Future<List<PlanOffer>> offers() async {
    if (!_live) return const [];
    final client = _ref.read(supabaseClientProvider);
    if (client.auth.currentUser == null) return const [];
    final rows = await client.rpc<List>('public_plan_offers');
    return rows
        .cast<Map<String, dynamic>>()
        .map(PlanOffer.read)
        .whereType<PlanOffer>()
        .toList();
  }

  /// Opens a pending gateway order and returns what the checkout addresses:
  /// the order id and the amount the server priced (after any promo code).
  Future<({String orderId, int amountUzs})> createOrder(
    String planCode, {
    String? promoCode,
  }) async {
    final data = await _ref
        .read(supabaseClientProvider)
        .rpc(
          'create_subscription_order',
          params: {'p_plan_code': planCode, 'p_promo_code': promoCode},
        );
    final row = data is List
        ? data.first as Map<String, dynamic>
        : data as Map<String, dynamic>;
    return (
      orderId: '${row['order_id']}',
      amountUzs: (row['amount_uzs'] as num).round(),
    );
  }

  /// The Visa / Mastercard page for an order: Multicard mints one per invoice
  /// through the shared `rahmat-invoice` function (any order kind).
  Future<String> cardCheckoutUrl({
    required String orderId,
    required String returnUrl,
  }) async {
    final res = await _ref
        .read(supabaseClientProvider)
        .functions
        .invoke(
          'rahmat-invoice',
          body: {'order_id': orderId, 'return_url': returnUrl},
        );
    final data = res.data;
    final url = data is Map && data['ok'] == true ? data['checkout_url'] : null;
    if (url is! String || url.isEmpty) {
      throw StateError('card_checkout_failed');
    }
    return url;
  }

  /// Pays from the employer's Hamyon in one step; returns the new end date.
  Future<DateTime?> buyWithWallet(String planCode, {String? promoCode}) async {
    final data = await _ref
        .read(supabaseClientProvider)
        .rpc(
          'buy_subscription',
          params: {'p_plan_code': planCode, 'p_promo_code': promoCode},
        );
    return data == null ? null : DateTime.tryParse('$data');
  }

  /// Starts the one free trial a person ever gets; returns its end date.
  Future<DateTime?> startTrial(String planCode) async {
    final data = await _ref
        .read(supabaseClientProvider)
        .rpc('start_subscription_trial', params: {'p_plan_code': planCode});
    return data == null ? null : DateTime.tryParse('$data');
  }

  /// What a promo code makes this plan cost; throws the database's reason
  /// when the code does not apply.
  Future<PromoQuote> checkPromo(String planCode, String code) async {
    final data = await _ref
        .read(supabaseClientProvider)
        .rpc(
          'check_promo_code',
          params: {'p_plan_code': planCode, 'p_code': code},
        );
    final row = data is List
        ? data.first as Map<String, dynamic>
        : data as Map<String, dynamic>;
    return PromoQuote.fromMap(row);
  }

  /// The person's last payments and periods (RLS: their own rows only).
  Future<SubscriptionHistory> history() async {
    const empty = (
      orders: <SubscriptionOrderRow>[],
      periods: <SubscriptionPeriodRow>[],
    );
    if (!_live) return empty;
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) return empty;
    final results = await Future.wait<dynamic>([
      client
          .from('subscription_orders')
          .select('plan_code, amount_uzs, promo_code, status, created_at')
          .eq('user_id', uid)
          .order('created_at', ascending: false)
          .limit(20),
      client
          .from('subscriptions')
          .select('plan_code, starts_at, ends_at, source, cancelled_at')
          .eq('user_id', uid)
          .order('starts_at', ascending: false)
          .limit(20),
    ]);
    return (
      orders: (results[0] as List)
          .map((r) => SubscriptionOrderRow.fromMap(r as Map<String, dynamic>))
          .toList(),
      periods: (results[1] as List)
          .map((r) => SubscriptionPeriodRow.fromMap(r as Map<String, dynamic>))
          .toList(),
    );
  }

  /// Logged when an employer opens a seeker's résumé (0115). Never throws:
  /// a failed log must not break the applicant screen.
  Future<void> logResumeView(String profileId) async {
    if (!_live || profileId.isEmpty) return;
    try {
      await _ref
          .read(supabaseClientProvider)
          .rpc<void>('log_resume_view', params: {'p_profile_id': profileId});
    } catch (_) {}
  }

  /// Companies that opened the caller's résumé in 30 days.
  Future<int> resumeViewCount() async {
    if (!_live) return 0;
    final n = await _ref
        .read(supabaseClientProvider)
        .rpc<dynamic>('my_resume_view_count');
    return (n as num?)?.toInt() ?? 0;
  }

  /// The list, or null when the caller's plan does not include it.
  Future<List<ResumeViewer>?> resumeViews() async {
    if (!_live) return const [];
    try {
      final rows = await _ref
          .read(supabaseClientProvider)
          .rpc<dynamic>('my_resume_views');
      return [
        for (final r in (rows as List? ?? const []))
          ResumeViewer.fromMap(r as Map<String, dynamic>),
      ];
    } on PostgrestException catch (e) {
      if (e.message.contains('entitlement_required')) return null;
      rethrow;
    }
  }

  /// Open vacancy ids of one premium collection (0119), newest first, or
  /// null when the caller's plan does not include collections.
  Future<List<String>?> collectionJobIds(String key) async {
    if (!_live) return const [];
    try {
      final rows = await _ref
          .read(supabaseClientProvider)
          .rpc<dynamic>(
            'premium_collection_jobs',
            params: {'p_key': key, 'p_limit': 40},
          );
      return [
        for (final r in (rows as List? ?? const []))
          r is Map ? '${r['premium_collection_jobs']}' : '$r',
      ];
    } on PostgrestException catch (e) {
      if (e.message.contains('entitlement_required')) return null;
      rethrow;
    }
  }

  /// This month's résumé broadcasts.
  Future<BroadcastQuota> broadcastQuota() async {
    if (!_live) return BroadcastQuota.fromRpc(null);
    final data = await _ref
        .read(supabaseClientProvider)
        .rpc<dynamic>('my_resume_broadcast_quota');
    return BroadcastQuota.fromRpc(data);
  }

  /// Sends the caller's résumé to up to five best-matching open vacancies
  /// (0119 `broadcast_resume`); the database checks the plan and the count.
  Future<BroadcastResult> broadcastResume() async {
    if (!_live) return const BroadcastSent(0);
    try {
      final data = await _ref
          .read(supabaseClientProvider)
          .rpc<dynamic>('broadcast_resume', params: {'p_count': 5});
      final sent = data is Map ? (data['sent'] as num?)?.toInt() ?? 0 : 0;
      return BroadcastSent(sent);
    } on PostgrestException catch (e) {
      final refusal = broadcastRefusalOf(e.message, e.hint);
      if (refusal != null) return refusal;
      rethrow;
    }
  }

  /// The caller's verification request.
  Future<WorkerVerification> myVerification() async {
    if (!_live) return WorkerVerification.fromRpc(null);
    final data = await _ref
        .read(supabaseClientProvider)
        .rpc<dynamic>('my_worker_verification');
    return WorkerVerification.fromRpc(data);
  }

  /// Asks for the caller's documents to be checked; the database sets the
  /// queue order from the plan (`fast_verification`).
  Future<void> requestVerification() async {
    if (!_live) return;
    await _ref
        .read(supabaseClientProvider)
        .rpc<dynamic>('request_worker_verification');
  }
}

/// One premium collection's vacancies (null = the plan does not include
/// collections), read from job_feed in the database's order.
final collectionJobsProvider = FutureProvider.autoDispose
    .family<List<Job>?, String>((ref, key) async {
      final ids = await ref
          .read(subscriptionRepositoryProvider)
          .collectionJobIds(key);
      if (ids == null) return null;
      final jobs = await ref.read(jobsRepositoryProvider).byIds(ids);
      return jobs.where((j) => j.status == 'open' && !j.isDaily).toList();
    });

final broadcastQuotaProvider = FutureProvider.autoDispose<BroadcastQuota>(
  (ref) => ref.read(subscriptionRepositoryProvider).broadcastQuota(),
);

final myVerificationProvider = FutureProvider.autoDispose<WorkerVerification>(
  (ref) => ref.read(subscriptionRepositoryProvider).myVerification(),
);

typedef ResumeViewsState = ({int count, List<ResumeViewer>? viewers});

/// The seeker's "who viewed my résumé" screen: the count for everyone, the
/// list (null = locked) for a plan with `resume_views`.
final resumeViewsProvider = FutureProvider.autoDispose<ResumeViewsState>((
  ref,
) async {
  final repo = ref.read(subscriptionRepositoryProvider);
  final results = await Future.wait<Object?>([
    repo.resumeViewCount(),
    repo.resumeViews(),
  ]);
  return (
    count: results[0]! as int,
    viewers: results[1] as List<ResumeViewer>?,
  );
});

final subscriptionRepositoryProvider = Provider<SubscriptionRepository>(
  (ref) => SubscriptionRepository(ref),
);

final subscriptionPlansProvider = FutureProvider<List<SubscriptionPlan>>(
  (ref) => ref.read(subscriptionRepositoryProvider).plans(),
);

final mySubscriptionProvider = FutureProvider<MySubscription?>(
  (ref) => ref.read(subscriptionRepositoryProvider).mine(),
);

final subscriptionHistoryProvider = FutureProvider<SubscriptionHistory>(
  (ref) => ref.read(subscriptionRepositoryProvider).history(),
);

/// Whether the platform sells subscriptions right now. Off while loading or
/// unknown, so no entry point flashes in before the answer.
final subscriptionsEnabledProvider = Provider<bool>(
  (ref) => ref.watch(mySubscriptionProvider).value?.enabled ?? false,
);

/// Whether the person may apply inside an early-access window. True while
/// loading or unknown: the notice is a hint, the database is the gate.
final hasEarlyAccessProvider = Provider<bool>((ref) {
  final mine = ref.watch(mySubscriptionProvider).value;
  return mine == null || mine.has('early_access');
});

/// Offers depend on the viewer's redemption history. Refresh as soon as
/// the next campaign expires, including while a catalog is left open.
final planOffersProvider = FutureProvider.autoDispose<List<PlanOffer>>((
  ref,
) async {
  ref.watch(currentUserIdProvider);
  try {
    final offers = await ref.watch(subscriptionRepositoryProvider).offers();
    if (!ref.mounted) return const [];
    final now = DateTime.now();
    final live = offers.where((o) => o.validUntil.isAfter(now)).toList()
      ..sort((a, b) => a.validUntil.compareTo(b.validUntil));
    if (live.isNotEmpty) {
      final timer = Timer(
        live.first.validUntil.difference(now),
        ref.invalidateSelf,
      );
      ref.onDispose(timer.cancel);
    }
    return live;
  } on PostgrestException {
    return const [];
  }
});

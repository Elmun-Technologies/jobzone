import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../domain/employer_analytics.dart';

/// The employer plan features of migration 0118 that the app uses: the
/// Brend / Premium highlight, vacancy analytics, the premium badge and the
/// vacancy view counter. Offline (tests) nothing is sold or counted.
class EmployerPlanRepository {
  EmployerPlanRepository(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;

  /// Lights up an open vacancy with the plan's look (`plan_highlight_job`).
  Future<HighlightResult> highlight(String jobId) async {
    if (!_live) return const HighlightLocked();
    try {
      final kind = await _ref
          .read(supabaseClientProvider)
          .rpc('plan_highlight_job', params: {'p_job_id': jobId});
      return HighlightDone(kind == 'premium' ? 'premium' : 'brand');
    } on PostgrestException catch (e) {
      final refusal = highlightRefusalOf(e.message, e.hint);
      if (refusal != null) return refusal;
      rethrow;
    }
  }

  /// The caller's vacancy analytics, or null without the `analytics` plan.
  Future<EmployerAnalytics?> analytics(int days) async {
    if (!_live) return null;
    try {
      final raw = await _ref
          .read(supabaseClientProvider)
          .rpc('employer_analytics', params: {'p_days': days});
      return EmployerAnalytics.fromJson(raw);
    } on PostgrestException catch (e) {
      if (e.message.contains('entitlement_required')) return null;
      rethrow;
    }
  }

  /// Whether a company carries the «Premium ish beruvchi» badge.
  Future<bool> isPremiumEmployer(String companyId) async {
    if (!_live || companyId.isEmpty) return false;
    try {
      final v = await _ref
          .read(supabaseClientProvider)
          .rpc('is_premium_employer', params: {'p_company_id': companyId});
      return v == true;
    } catch (_) {
      return false;
    }
  }

  /// Counts one open of a vacancy page. Analytics only: never throws.
  Future<void> logJobView(String jobId) async {
    if (!_live || jobId.isEmpty) return;
    try {
      await _ref
          .read(supabaseClientProvider)
          .rpc('log_job_view', params: {'p_job_id': jobId});
    } catch (_) {}
  }
}

final employerPlanRepositoryProvider = Provider<EmployerPlanRepository>(
  (ref) => EmployerPlanRepository(ref),
);

final employerAnalyticsProvider = FutureProvider.autoDispose
    .family<EmployerAnalytics?, int>(
      (ref, days) => ref.read(employerPlanRepositoryProvider).analytics(days),
    );

final premiumEmployerProvider = FutureProvider.autoDispose.family<bool, String>(
  (ref, companyId) =>
      ref.read(employerPlanRepositoryProvider).isPremiumEmployer(companyId),
);

/// Watched by the job page: counts the view once while the page is open.
final jobViewLoggerProvider = FutureProvider.autoDispose.family<void, String>(
  (ref, jobId) => ref.read(employerPlanRepositoryProvider).logJobView(jobId),
);

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/supabase/supabase_providers.dart';
import '../../../shared/enums/enums.dart';
import '../../subscriptions/data/subscription_repository.dart';
import '../domain/application_activity.dart';

/// A fresh snapshot on every visit. Avoid fetching jobs, letters and résumés
/// for a chart, and page by id so older activity survives the API row limit.
final candidateActivityProvider =
    FutureProvider.autoDispose<List<ApplicationActivity>>((ref) async {
      final uid = ref.watch(currentUserIdProvider);
      if (uid == null) return const [];
      final client = ref.watch(supabaseClientProvider);
      final activity = <ApplicationActivity>[];
      const size = 500;
      String? cursor;
      while (ref.mounted) {
        final query = client
            .from('applications')
            .select('id, applied_at, current_status')
            .eq('applicant_id', uid);
        final page = await (cursor == null ? query : query.gt('id', cursor))
            .order('id', ascending: true)
            .limit(size);
        for (final row in page) {
          activity.add((
            appliedAt: DateTime.parse(row['applied_at'] as String),
            status:
                ApplicationStatus.fromWire(row['current_status'] as String) ??
                (throw const FormatException('Unknown application status')),
          ));
        }
        if (page.length < size) break;
        cursor = page.last['id'] as String;
      }
      return activity;
    });

/// Count only. The résumé details screen handles the plan-gated viewer list.
final candidateViewCountProvider = FutureProvider.autoDispose<int>((ref) async {
  if (ref.watch(currentUserIdProvider) == null) return 0;
  return ref.watch(subscriptionRepositoryProvider).resumeViewCount();
});

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/config/env.dart';
import '../../core/supabase/supabase_providers.dart';
import '../../localization/l10n_extension.dart';
import '../subscriptions/domain/subscription_plan.dart';
import '../subscriptions/presentation/subscription_labels.dart';

typedef Advice = ({SubscriptionPlan plan, Map<String, int> limits});
Advice? planAdvice(
  List<SubscriptionPlan> tiers,
  String code,
  Map<String, int> usage,
) {
  final current = tiers.where((p) => p.code == code).firstOrNull;
  if (current == null) return null;
  final limits = <String, int>{};
  for (final e in usage.entries) {
    if (e.key == 'saved_searches' && usage['quota'] == -1) continue;
    final n = e.key == 'saved_searches' && usage.containsKey('quota')
        ? usage['quota']
        : current.entitlements[e.key];
    if (n is int && n > 0 && e.value * 5 >= n * 4) limits[e.key] = n;
  }
  if (limits.isEmpty) return null;
  final options =
      tiers
          .where(
            (p) =>
                p.rank > current.rank &&
                p.audience == current.audience &&
                p.priceUzs > 0 &&
                p.durationDays == current.durationDays &&
                limits.entries.every((e) {
                  final cap = p.entitlements[e.key];
                  return cap is int &&
                      (cap == -1 || cap > e.value && cap > usage[e.key]!);
                }),
          )
          .toList()
        ..sort(
          (a, b) => a.priceUzs == b.priceUzs
              ? a.rank.compareTo(b.rank)
              : a.priceUzs.compareTo(b.priceUzs),
        );
  return options.isEmpty ? null : (plan: options.first, limits: limits);
}

final _usage = FutureProvider.autoDispose.family<Map<String, int>, bool>((
  ref,
  boss,
) async {
  final id = ref.watch(currentUserIdProvider);
  if (id == null || !Env.hasSupabase) return {};
  final db = ref.watch(supabaseClientProvider);
  if (!boss) {
    final q = await db.rpc('my_saved_search_quota').maybeSingle();
    return {'saved_searches': q?['used'] ?? 0, 'quota': q?['quota'] ?? -1};
  }
  final rows = await db.rpc<List>('my_employer_quota');
  return {
    for (final r in rows)
      if ([
        'candidate_contacts',
        'candidate_invites',
        'brand_listings',
      ].contains(r['key']))
        r['key'] as String: (r['used'] as num).toInt(),
  };
});

class PlanHint extends ConsumerWidget {
  const PlanHint(this.tiers, this.code, this.boss, {super.key});
  final List<SubscriptionPlan> tiers;
  final String code;
  final bool boss;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final used = ref.watch(_usage(boss)).asData?.value ?? {};
    final advice = planAdvice(tiers, code, used);
    if (advice == null) return const SizedBox.shrink();
    final l = context.l10n;
    return Card(
      child: ListTile(
        leading: const Icon(Icons.insights),
        title: Text('${l.journeySuggest} · ${advice.plan.name}'),
        subtitle: Text(
          advice.limits.entries
              .map((e) {
                final cap = advice.plan.entitlements[e.key];
                return '${planFeatureLabel(l, e.key)} · ${used[e.key]} / ${e.value} → ${cap == -1 ? "∞" : cap}';
              })
              .join('\n'),
        ),
      ),
    );
  }
}

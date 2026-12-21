import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../ai_screening/data/ai_screening_repository.dart';
import '../../monetization/domain/promotion.dart' show formatUzs;
import '../data/subscription_repository.dart';
import '../domain/plan_comparison.dart';
import '../domain/subscription_plan.dart';
import 'plans_page.dart';
import 'subscription_labels.dart';

/// "My plan": the plan in force and until when, what it gives, and the last
/// payments and periods. Renewing re-opens the same plan's checkout (a paid
/// period is added on top of the one running, never instead of it).
class MyPlanPage extends ConsumerWidget {
  const MyPlanPage({super.key, required this.audience});

  final PlanAudience audience;

  bool get _employer => audience == PlanAudience.employer;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final mineAsync = ref.watch(mySubscriptionProvider);
    final plans = ref.watch(subscriptionPlansProvider).value ?? const [];
    final history = ref.watch(subscriptionHistoryProvider).value;
    final ai =
        _employer && ref.watch(screeningQuotaProvider).value?.enabled == true;

    String planName(String code) =>
        plans.where((p) => p.code == code).firstOrNull?.name ?? code;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.myPlanTitle),
            ),
            Expanded(
              child: mineAsync.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(mySubscriptionProvider),
                ),
                data: (mine) {
                  final plan = mine == null
                      ? null
                      : plans.where((p) => p.code == mine.planCode).firstOrNull;
                  final features = plan == null
                      ? const <PlanFeature>[]
                      : planFeatures(plan).where((f) => showPlanFeature(f, ai));
                  return RefreshIndicator(
                    onRefresh: () async {
                      ref.invalidate(mySubscriptionProvider);
                      ref.invalidate(subscriptionHistoryProvider);
                      await ref.read(mySubscriptionProvider.future);
                    },
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.lg,
                        0,
                        AppSpacing.lg,
                        AppSpacing.xl,
                      ),
                      children: [
                        _CurrentCard(
                          mine: mine,
                          onRenew: mine != null && mine.isPaid && mine.enabled
                              ? () => context.push(
                                  _employer
                                      ? Routes.employerPlanCheckout(
                                          mine.planCode,
                                        )
                                      : Routes.planCheckout(mine.planCode),
                                )
                              : null,
                          onPlans: () => context.push(
                            _employer ? Routes.employerPlans : Routes.plans,
                          ),
                        ),
                        if (mine != null && !mine.enabled) ...[
                          const SizedBox(height: AppSpacing.lg),
                          PlanNotice(
                            icon: Icons.info_outline_rounded,
                            text: l.planDisabled,
                          ),
                        ],
                        if (features.isNotEmpty) ...[
                          const SizedBox(height: AppSpacing.xl),
                          _Heading(l.myPlanGives),
                          for (final f in features) PlanFeatureRow(feature: f),
                        ],
                        const SizedBox(height: AppSpacing.xl),
                        _Heading(l.myPlanPayments),
                        if (history == null || history.orders.isEmpty)
                          _Muted(l.myPlanNoPayments)
                        else
                          for (final o in history.orders)
                            _HistoryRow(
                              title: planName(o.planCode),
                              subtitle: [
                                DateFormat.yMMMd().format(
                                  o.createdAt.toLocal(),
                                ),
                                if (o.promoCode case final c?)
                                  l.myPlanPromoUsed(c),
                              ].join(' · '),
                              value: formatUzs(o.amountUzs),
                              tag: orderStatusLabel(l, o.status),
                              tagOk: o.isPaid,
                            ),
                        if (history != null && history.periods.isNotEmpty) ...[
                          const SizedBox(height: AppSpacing.xl),
                          _Heading(l.myPlanPeriods),
                          for (final p in history.periods)
                            _HistoryRow(
                              title: planName(p.planCode),
                              subtitle:
                                  '${DateFormat.yMMMd().format(p.startsAt.toLocal())}'
                                  ' – '
                                  '${DateFormat.yMMMd().format(p.endsAt.toLocal())}',
                              value: periodSourceLabel(l, p.source),
                              tag: p.cancelled ? l.myPlanStatusCancelled : null,
                              tagOk: false,
                            ),
                        ],
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CurrentCard extends StatelessWidget {
  const _CurrentCard({
    required this.mine,
    required this.onRenew,
    required this.onPlans,
  });

  final MySubscription? mine;
  final VoidCallback? onRenew;
  final VoidCallback onPlans;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final paid = mine?.isPaid ?? false;
    final tagline = mine == null ? null : planTagline(l, mine!.planCode);
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(
          color: paid ? colors.primary : colors.border,
          width: paid ? 1.5 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            paid ? mine!.name : l.myPlanFree,
            style: context.text.titleLarge?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          if (paid)
            Text(
              l.myPlanUntil(DateFormat.yMMMd().format(mine!.endsAt!.toLocal())),
              style: context.text.bodyMedium?.copyWith(
                color: colors.primary,
                fontWeight: FontWeight.w700,
              ),
            ),
          if (tagline != null) ...[
            const SizedBox(height: AppSpacing.xs),
            Text(
              tagline,
              style: context.text.bodySmall?.copyWith(
                color: colors.textSecondary,
              ),
            ),
          ],
          if (mine?.enabled ?? false) ...[
            const SizedBox(height: AppSpacing.md),
            if (onRenew != null) ...[
              JzPrimaryButton(label: l.myPlanRenew, onPressed: onRenew),
              const SizedBox(height: AppSpacing.sm),
              OutlinedButton(
                onPressed: onPlans,
                style: OutlinedButton.styleFrom(
                  shape: const StadiumBorder(),
                  minimumSize: const Size.fromHeight(48),
                ),
                child: Text(l.myPlanUpgrade),
              ),
            ] else
              JzPrimaryButton(label: l.myPlanUpgrade, onPressed: onPlans),
          ],
        ],
      ),
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.sm),
    child: Text(
      text,
      style: context.text.titleSmall?.copyWith(fontWeight: FontWeight.w700),
    ),
  );
}

class _Muted extends StatelessWidget {
  const _Muted(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: context.text.bodySmall?.copyWith(
      color: context.colors.textSecondary,
    ),
  );
}

class _HistoryRow extends StatelessWidget {
  const _HistoryRow({
    required this.title,
    required this.subtitle,
    required this.value,
    required this.tag,
    required this.tagOk,
  });

  final String title;
  final String subtitle;
  final String value;
  final String? tag;
  final bool tagOk;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: context.text.bodyLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  subtitle,
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                value,
                style: context.text.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (tag != null)
                Text(
                  tag!,
                  style: context.text.bodySmall?.copyWith(
                    color: tagOk ? colors.success : colors.textSecondary,
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

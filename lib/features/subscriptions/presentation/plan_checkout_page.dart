import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show PostgrestException;
import 'package:url_launcher/url_launcher.dart';

import '../../../app/router/routes.dart';
import '../../../core/config/env.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../ai_screening/data/ai_screening_repository.dart';
import '../../employer/data/wallet_repository.dart';
import '../../monetization/domain/checkout_url.dart';
import '../../monetization/domain/promotion.dart' show formatUzs;
import '../data/subscription_repository.dart';
import '../domain/plan_comparison.dart';
import '../domain/subscription_plan.dart';
import 'plans_page.dart';
import 'subscription_labels.dart';

/// Buying one plan. Three ways in, all priced by the database:
///  - the free trial (once per person, when the plan has one);
///  - a gateway — Payme, Click or a Visa / Mastercard card page: the order is
///    opened here, paid in the system browser, and the provider's callback
///    opens the period; meanwhile this screen polls the plan, so coming back
///    to the app shows it already on;
///  - the Hamyon (employers): one atomic step server-side.
/// A promo code is checked here only to show the new total — the order itself
/// prices it again.
class PlanCheckoutPage extends ConsumerStatefulWidget {
  const PlanCheckoutPage({
    super.key,
    required this.planCode,
    required this.audience,
    this.initialPromo,
  });

  final String planCode;
  final String? initialPromo;
  final PlanAudience audience;

  @override
  ConsumerState<PlanCheckoutPage> createState() => _PlanCheckoutPageState();
}

class _PlanCheckoutPageState extends ConsumerState<PlanCheckoutPage> {
  late final _promo = TextEditingController(text: widget.initialPromo);
  bool _initialPromoChecked = false;

  bool get _promoPending =>
      _checkingPromo ||
      (normalizePromo(_promo.text).isNotEmpty &&
          _quote?.code != normalizePromo(_promo.text));
  String? _provider;
  PromoQuote? _quote;
  bool _busy = false;
  bool _checkingPromo = false;
  bool _awaiting = false;
  DateTime? _endsBefore;
  Timer? _poll;

  bool get _employer => widget.audience == PlanAudience.employer;

  String get _myPlanRoute => _employer ? Routes.employerMyPlan : Routes.myPlan;

  List<String> get _providers => [
    if (Env.hasPayme) 'payme',
    if (Env.hasClick) 'click',
    if (Env.hasRahmat) 'card',
    if (_employer) 'wallet',
  ];

  @override
  void dispose() {
    _poll?.cancel();
    _promo.dispose();
    super.dispose();
  }

  String _errorText(Object e) {
    final l = context.l10n;
    final msg = e is PostgrestException ? e.message : '$e';
    return subscriptionErrorLabel(l, subscriptionErrorOf(msg)) ?? l.errUnknown;
  }

  Future<void> _applyPromo() async {
    if (_busy || _checkingPromo || _awaiting) return;
    final code = normalizePromo(_promo.text);
    if (code.isEmpty) {
      setState(() => _quote = null);
      return;
    }
    if (!isPromoShape(code)) {
      showErrorSnack(context, context.l10n.planErrPromoInvalid);
      return;
    }
    setState(() => _checkingPromo = true);
    try {
      final quote = await ref
          .read(subscriptionRepositoryProvider)
          .checkPromo(widget.planCode, code);
      if (mounted && normalizePromo(_promo.text) == quote.code) {
        setState(() => _quote = quote);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _quote = null);
        ref.invalidate(planOffersProvider);
        showErrorSnack(context, _errorText(e));
      }
    } finally {
      if (mounted) setState(() => _checkingPromo = false);
    }
  }

  /// Leaves for "My plan" once the period is on, refreshing what it moved.
  void _done(String message) {
    _poll?.cancel();
    ref.invalidate(mySubscriptionProvider);
    ref.invalidate(planOffersProvider);
    ref.invalidate(subscriptionHistoryProvider);
    if (_employer) ref.invalidate(walletProvider);
    showSuccessSnack(context, message);
    context.pushReplacement(_myPlanRoute);
  }

  Future<void> _startTrial(SubscriptionPlan plan) async {
    setState(() => _busy = true);
    try {
      await ref.read(subscriptionRepositoryProvider).startTrial(plan.code);
      if (mounted) _done(context.l10n.planTrialStarted);
    } catch (e) {
      if (mounted) showErrorSnack(context, _errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pay(SubscriptionPlan plan) async {
    final l = context.l10n;
    final provider = _provider;
    if (provider == null || _promoPending || _busy) return;
    final promo = _quote?.code;
    setState(() => _busy = true);
    try {
      final repo = ref.read(subscriptionRepositoryProvider);
      if (promo != null) {
        // Reconfirm a quote after the checkout has been left open. Never
        // silently turn an expired offer into a full-price wallet purchase.
        final PromoQuote fresh;
        try {
          fresh = await repo.checkPromo(plan.code, promo);
        } catch (_) {
          if (mounted) {
            setState(() => _quote = null);
            ref.invalidate(planOffersProvider);
          }
          rethrow;
        }
        if (!mounted) return;
        if (fresh.amountUzs != _quote?.amountUzs ||
            fresh.percentOff != _quote?.percentOff) {
          setState(() => _quote = fresh);
          showErrorSnack(context, l.planOfferChanged);
          return;
        }
      }
      if (provider == 'wallet') {
        await repo.buyWithWallet(plan.code, promoCode: promo);
        if (mounted) _done(l.planActivated(plan.name));
        return;
      }
      final locale = Localizations.localeOf(context).languageCode;
      _endsBefore = ref.read(mySubscriptionProvider).value?.endsAt;
      final order = await repo.createOrder(plan.code, promoCode: promo);
      if (!mounted) return;
      if (order.amountUzs != (_quote?.amountUzs ?? plan.priceUzs)) {
        ref.invalidate(subscriptionPlansProvider);
        ref.invalidate(planOffersProvider);
        setState(() => _quote = null);
        showErrorSnack(context, l.planOfferChanged);
        return;
      }
      // The gateway needs a page to send the payer back to; the web "my plan"
      // page is that landing spot, while the app confirms by polling.
      final returnUrl = '${Env.webBaseUrl}/$locale/account/tarif?paid=1';
      final String url;
      if (provider == 'card') {
        url = await repo.cardCheckoutUrl(
          orderId: order.orderId,
          returnUrl: returnUrl,
        );
      } else if (provider == 'click') {
        url = clickCheckoutUrl(
          serviceId: Env.clickServiceId,
          merchantId: Env.clickMerchantId,
          orderId: order.orderId,
          amountUzs: order.amountUzs,
          returnUrl: returnUrl,
        );
      } else {
        url = paymeCheckoutUrl(
          merchantId: Env.paymeMerchantId,
          orderId: order.orderId,
          amountUzs: order.amountUzs,
          returnUrl: returnUrl,
        );
      }
      final launched = await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      );
      if (!mounted) return;
      if (!launched) {
        showErrorSnack(context, l.payError);
        return;
      }
      setState(() => _awaiting = true);
      _poll?.cancel();
      _poll = Timer.periodic(
        const Duration(seconds: 3),
        (_) => _checkPaid(plan),
      );
    } catch (e) {
      if (mounted) showErrorSnack(context, _errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Paid once this plan is in force with a later end than before the order.
  Future<void> _checkPaid(SubscriptionPlan plan) async {
    ref.invalidate(mySubscriptionProvider);
    final MySubscription? mine;
    try {
      mine = await ref.read(mySubscriptionProvider.future);
    } catch (_) {
      return;
    }
    if (!mounted || mine == null) return;
    final ends = mine.endsAt;
    final moved =
        ends != null && (_endsBefore == null || ends.isAfter(_endsBefore!));
    if (mine.planCode == plan.code && moved) {
      setState(() => _awaiting = false);
      _done(context.l10n.planActivated(plan.name));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final plansAsync = ref.watch(subscriptionPlansProvider);
    final mine = ref.watch(mySubscriptionProvider).value;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.planCheckoutTitle),
            ),
            Expanded(
              child: plansAsync.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(subscriptionPlansProvider),
                ),
                data: (plans) {
                  final plan = plans
                      .where(
                        (p) =>
                            p.code == widget.planCode &&
                            p.audience == widget.audience,
                      )
                      .firstOrNull;
                  if (plan == null) {
                    return JzEmptyState(
                      icon: Icons.workspace_premium_outlined,
                      title: l.planErrUnknownPlan,
                    );
                  }
                  return _body(plan, mine);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _body(SubscriptionPlan plan, MySubscription? mine) {
    final l = context.l10n;
    final colors = context.colors;
    final enabled =
        mine != null && mine.enabled && mine.audience == widget.audience;
    final balance = _employer
        ? ref.watch(walletProvider).value?.balanceUzs ?? 0
        : 0;
    final amount = _quote?.amountUzs ?? plan.priceUzs;
    final providers = _providers;
    final canBuy = enabled && !plan.isFree;
    final trial = canTryPlan(plan, mine);
    if (canBuy && !_initialPromoChecked && widget.initialPromo != null) {
      _initialPromoChecked = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _applyPromo();
      });
    }
    final walletShort = _provider == 'wallet' && balance < amount;

    return Column(
      children: [
        Expanded(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              0,
              AppSpacing.lg,
              AppSpacing.lg,
            ),
            children: [
              _Summary(plan: plan, quote: _quote),
              const SizedBox(height: AppSpacing.lg),
              if (plan.isFree)
                PlanNotice(
                  icon: Icons.info_outline_rounded,
                  text: l.planFreeNote,
                )
              else if (!enabled)
                PlanNotice(
                  icon: Icons.info_outline_rounded,
                  text: l.planErrDisabled,
                )
              else ...[
                if (mine.isPaid && plan.rank != mine.rank) ...[
                  PlanNotice(
                    icon: Icons.schedule_rounded,
                    text: plan.rank > mine.rank
                        ? l.planStartsNow
                        : l.planStartsLater,
                  ),
                  const SizedBox(height: AppSpacing.md),
                ],
                if (_awaiting) ...[
                  PlanNotice(
                    icon: Icons.hourglass_top_rounded,
                    text: l.planAwaiting,
                    warning: true,
                  ),
                  const SizedBox(height: AppSpacing.lg),
                ],
                if (trial) ...[
                  _TrialBox(
                    days: plan.trialDays,
                    busy: _busy,
                    onStart: () => _startTrial(plan),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                ],
                Text(
                  l.planPayMethod,
                  style: context.text.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
                if (providers.isEmpty)
                  PlanNotice(
                    icon: Icons.info_outline_rounded,
                    text: l.planNoProviders,
                    warning: true,
                  )
                else
                  for (final p in providers)
                    _ProviderTile(
                      title: switch (p) {
                        'payme' => 'Payme',
                        'click' => 'Click',
                        'card' => l.planPayCard,
                        _ => l.planPayWallet,
                      },
                      subtitle: switch (p) {
                        'payme' => l.planPayPaymeDesc,
                        'click' => l.planPayClickDesc,
                        'card' => l.planPayCardDesc,
                        _ => l.planPayWalletDesc(formatUzs(balance)),
                      },
                      selected: _provider == p,
                      onTap: () => setState(() => _provider = p),
                    ),
                const SizedBox(height: AppSpacing.lg),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: JzTextField(
                        label: l.planPromo,
                        hint: l.planPromoHint,
                        controller: _promo,
                        readOnly: _busy || _checkingPromo,
                        onChanged: (_) => setState(() => _quote = null),
                        textInputAction: TextInputAction.done,
                        onSubmitted: (_) => _applyPromo(),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Padding(
                      padding: const EdgeInsets.only(top: AppSpacing.xl),
                      child: TextButton(
                        onPressed: _busy || _checkingPromo ? null : _applyPromo,
                        child: Text(l.planPromoApply),
                      ),
                    ),
                  ],
                ),
                if (_promoPending && !_checkingPromo) Text(l.planConfirmPromo),
                if (_quote case final q?) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    '${l.planPromoApplied(q.percentOff)} · '
                    '${l.planListPrice}: ${formatUzs(q.listPriceUzs)}',
                    style: context.text.bodySmall?.copyWith(
                      color: colors.success,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
                const SizedBox(height: AppSpacing.lg),
                Text(
                  l.planCardSafe,
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  l.offerNote,
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
              ],
            ],
          ),
        ),
        if (canBuy && providers.isNotEmpty)
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: walletShort && !_promoPending
                  // Short on the Hamyon: the button becomes the way to fix
                  // that, carrying the shortfall to the top-up screen.
                  ? JzPrimaryButton(
                      label: l.topUpWalletCta,
                      onPressed: () => context.push(
                        Routes.employerWallet,
                        extra: (amount - balance).ceil(),
                      ),
                    )
                  : JzPrimaryButton(
                      label: l.planPayCta(formatUzs(amount)),
                      loading: _busy,
                      onPressed: _busy || _promoPending || _provider == null
                          ? null
                          : () => _pay(plan),
                    ),
            ),
          ),
      ],
    );
  }
}

class _Summary extends ConsumerWidget {
  const _Summary({required this.plan, required this.quote});
  final PromoQuote? quote;

  final SubscriptionPlan plan;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final tagline = planTagline(l, plan.code);
    final ai =
        plan.audience == PlanAudience.employer &&
        ref.watch(screeningQuotaProvider).value?.enabled == true;
    final features = planFeatures(plan).where((f) => showPlanFeature(f, ai));
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.primary, width: 1.5),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            plan.name,
            style: context.text.titleMedium?.copyWith(
              fontWeight: FontWeight.w800,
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
          const SizedBox(height: AppSpacing.sm),
          Text(
            plan.isFree
                ? l.planFree
                : '${formatUzs(quote?.amountUzs ?? plan.priceUzs)} · '
                      '${l.planPeriodDays(plan.durationDays)}',
            style: context.text.titleMedium?.copyWith(
              color: colors.primary,
              fontWeight: FontWeight.w800,
            ),
          ),
          if (features.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.md),
            for (final f in features) PlanFeatureRow(feature: f),
          ],
        ],
      ),
    );
  }
}

class _TrialBox extends StatelessWidget {
  const _TrialBox({
    required this.days,
    required this.busy,
    required this.onStart,
  });

  final int days;
  final bool busy;
  final VoidCallback onStart;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.success.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.success.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l.planTrialTitle(days),
            style: context.text.titleSmall?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(l.planTrialBody, style: context.text.bodySmall),
          const SizedBox(height: AppSpacing.md),
          OutlinedButton(
            onPressed: busy ? null : onStart,
            style: OutlinedButton.styleFrom(
              shape: const StadiumBorder(),
              minimumSize: const Size.fromHeight(48),
            ),
            child: Text(l.planTrialStart),
          ),
        ],
      ),
    );
  }
}

class _ProviderTile extends StatelessWidget {
  const _ProviderTile({
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.md),
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(AppRadius.lg),
            border: Border.all(
              color: selected ? colors.primary : colors.border,
              width: selected ? 1.5 : 1,
            ),
          ),
          child: Row(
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
              JzRadio(selected: selected),
            ],
          ),
        ),
      ),
    );
  }
}

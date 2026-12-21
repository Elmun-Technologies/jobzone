import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../core/config/env.dart';
import '../../../../core/feedback/app_feedback.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../monetization/data/monetization_repository.dart';
import '../../../monetization/domain/checkout_url.dart';
import '../../../monetization/domain/listing_tier.dart';
import '../../../monetization/domain/promotion.dart' show formatUzs;
import '../../../monetization/presentation/widgets/listing_tier_card.dart';
import '../../data/employer_jobs_repository.dart';
import '../../data/wallet_repository.dart';

/// A draft buys its initial tier. A live listing buys a strict upgrade.
/// Both use the same gateway orders and confirm the exact order via RLS.
class ListingPaymentPage extends ConsumerStatefulWidget {
  const ListingPaymentPage({
    super.key,
    required this.jobId,
    required this.jobTitle,
    this.scheduledFor,
  }) : upgrades = null;

  ListingPaymentPage.upgrade({
    super.key,
    required this.jobId,
    required this.jobTitle,
    required List<ListingTierInfo> upgrades,
  }) : assert(upgrades.isNotEmpty),
       upgrades = List.unmodifiable(upgrades),
       scheduledFor = null;

  final List<ListingTierInfo>? upgrades;

  final String jobId;
  final String jobTitle;

  /// Set when the vacancy is scheduled: it is paid for now but stays a draft
  /// until this time (0076), so success can't be detected by waiting for
  /// `status = 'open'` — the paid order is the signal instead.
  final DateTime? scheduledFor;

  @override
  ConsumerState<ListingPaymentPage> createState() => _ListingPaymentPageState();
}

enum _Phase { selecting, confirming, paid }

class _ListingPaymentPageState extends ConsumerState<ListingPaymentPage> {
  // Brend is the default — the nudge tier (its logo lights up).
  late ListingTierInfo _choice =
      widget.upgrades?.first ??
      kListingTiers.firstWhere((option) => option.featured);
  bool get _upgrading => widget.upgrades != null;
  String get _tierCode => 'tier_${_choice.tier.name}';
  bool _checking = false;
  bool _manualOnly = false;
  _Phase _phase = _Phase.selecting;
  bool _busy = false;
  Timer? _poll;

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  String get _locale => Localizations.localeOf(context).languageCode;

  /// Hamyon settles atomically. External gateways confirm asynchronously.
  Future<void> _pay(String provider) async {
    if (_busy || _phase != _Phase.selecting) return;
    setState(() => _busy = true);
    final repo = ref.read(employerJobsRepositoryProvider);
    // Read the locale before any await so we don't touch context afterwards.
    final locale = _locale;
    try {
      if (_upgrading) {
        final available = await repo.canUpgradeListing(widget.jobId);
        if (!mounted) return;
        if (!available) {
          ref.invalidate(listingPaymentRequiredProvider);
          ref.invalidate(myJobsProvider);
          showErrorSnack(context, context.l10n.payError);
          Navigator.of(context).pop();
          return;
        }
      }
      if (provider == 'wallet') {
        await ref
            .read(monetizationRepositoryProvider)
            .purchase(
              jobId: widget.jobId,
              productCode: _tierCode,
              expectedPriceUzs: _choice.priceUzs,
            );
        if (!mounted) return;
        ref.invalidate(walletProvider);
        _paid();
        return;
      }
      final order = await repo.createListingOrder(
        jobId: widget.jobId,
        tierCode: _tierCode,
      );
      if (!mounted) return;
      if (_upgrading && order.amountUzs != _choice.priceUzs) {
        throw StateError('price_changed');
      }
      final returnUrl = listingPaymentReturnUrl(
        webBaseUrl: Env.webBaseUrl,
        locale: locale,
        jobId: widget.jobId,
        orderId: order.orderId,
        tierCode: _tierCode,
      );
      final String url;
      if (provider == 'rahmat') {
        url = await repo.createRahmatCheckout(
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
      if (!mounted) return;
      final launched = await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      );
      if (!mounted) return;
      if (!launched) {
        showErrorSnack(context, context.l10n.payError);
        return;
      }
      setState(() {
        _phase = _Phase.confirming;
        _manualOnly = false;
      });
      _orderId = order.orderId;
      _poll = Timer.periodic(const Duration(seconds: 3), (timer) {
        // After five minutes leave manual checks available without keeping a
        // background network loop running indefinitely on this route.
        if (timer.tick >= 100) {
          timer.cancel();
          setState(() => _manualOnly = true);
        }
        _checkStatus();
      });
    } catch (e) {
      if (!mounted) return;
      final message = e.toString();
      final insufficient = message.contains('insufficient_funds');
      if (insufficient) ref.invalidate(walletProvider);
      showErrorSnack(
        context,
        insufficient ? context.l10n.planErrInsufficient : context.l10n.payError,
      );
      if (_upgrading &&
          (e is UnknownProductError ||
              message.contains('not_an_upgrade') ||
              message.contains('price_changed') ||
              message.contains('not_open') ||
              message.contains('unknown_product') ||
              message.contains('not_draft'))) {
        ref.invalidate(promotionProductsProvider);
        ref.invalidate(myJobsProvider);
        Navigator.of(context).pop();
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Same dd.MM.yyyy HH:mm shape the post screen shows when picking the time,
  /// so the employer recognises the moment they chose.
  String _fmtDateTime(DateTime d) =>
      '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}'
      '.${d.year} ${d.hour.toString().padLeft(2, '0')}:'
      '${d.minute.toString().padLeft(2, '0')}';

  late String _orderId;

  void _paid() {
    if (_phase == _Phase.paid) return;
    AppFeedback.confirmed();
    _poll?.cancel();
    ref.invalidate(myJobsProvider);
    ref.invalidate(myOrdersProvider);
    setState(() => _phase = _Phase.paid);
  }

  Future<void> _checkStatus({bool manual = false}) async {
    if (_checking || _phase != _Phase.confirming) return;
    _checking = true;
    try {
      final status = await ref
          .read(employerJobsRepositoryProvider)
          .listingOrderStatus(
            jobId: widget.jobId,
            orderId: _orderId,
            tierCode: _tierCode,
          );
      if (!mounted) return;
      if (status == 'paid') {
        _paid();
      } else if (status != 'pending') {
        _poll?.cancel();
        setState(() => _phase = _Phase.selecting);
        showErrorSnack(context, switch (status) {
          'cancelled' => context.l10n.orderStatusCancelled,
          'refunded' => context.l10n.orderStatusRefunded,
          _ => context.l10n.errUnknown,
        });
      } else if (manual) {
        showInfoSnack(context, context.l10n.orderStatusPending);
      }
    } catch (_) {
      // Losing connectivity while the gateway is open isn't a failed charge.
      if (manual && mounted) showErrorSnack(context, context.l10n.errUnknown);
    } finally {
      _checking = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(
                title: _upgrading ? l.promoteCta : l.payListingTitle,
              ),
            ),
            Expanded(
              child: switch (_phase) {
                _Phase.selecting => _buildSelecting(context),
                _Phase.confirming => _buildConfirming(context),
                _Phase.paid => _buildPaid(context),
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSelecting(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final balance = _upgrading
        ? ref.watch(walletProvider).value?.balanceUzs ?? 0
        : 0;
    final walletReady = _upgrading && balance >= _choice.priceUzs;
    final configured = Env.hasPaymentGateway || walletReady;
    return ListView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        AppSpacing.lg,
      ),
      children: [
        Text(
          _upgrading ? widget.jobTitle : l.payListingSubtitle(widget.jobTitle),
          style: context.text.bodyMedium?.copyWith(color: colors.textSecondary),
        ),
        const SizedBox(height: AppSpacing.lg),
        for (final info in widget.upgrades ?? kListingTiers)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: ListingTierCard(
              info: info,
              selected: info.tier == _choice.tier,
              onTap: _busy ? null : () => setState(() => _choice = info),
            ),
          ),
        const SizedBox(height: AppSpacing.sm),
        if (!configured)
          Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: colors.chipBackground,
              borderRadius: BorderRadius.circular(AppRadius.md),
              border: Border.all(color: colors.border),
            ),
            child: Text(
              l.payUnconfigured,
              style: context.text.bodySmall?.copyWith(
                color: colors.textSecondary,
              ),
            ),
          )
        else ...[
          if (_upgrading) ...[
            Text(
              '${l.toPayLabel} · ${formatUzs(_choice.priceUzs)}',
              textAlign: TextAlign.center,
              style: context.text.titleMedium,
            ),
            const SizedBox(height: AppSpacing.sm),
          ],
          if (walletReady) ...[
            Text(
              l.planPayWalletDesc(formatUzs(balance)),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpacing.sm),
            JzPrimaryButton(
              label: l.checkoutPayFromWallet,
              hapticOnPress: false,
              loading: _busy,
              onPressed: () => _pay('wallet'),
            ),
            const SizedBox(height: AppSpacing.sm),
          ],
          // Rahmat is the primary CTA when enabled — its hosted checkout gives
          // the payer every rail (Uzcard/Humo/Visa/MC/Payme/Click/Uzum) in one
          // sheet. Payme/Click stay below as direct-provider fallbacks.
          if (Env.hasRahmat)
            JzPrimaryButton(
              label: l.payWithCard,
              icon: Icons.qr_code_2_rounded,
              loading: _busy,
              onPressed: _busy ? null : () => _pay('rahmat'),
            ),
          if (Env.hasRahmat && (Env.hasPayme || Env.hasClick))
            const SizedBox(height: AppSpacing.sm),
          if (Env.hasPayme)
            Env.hasRahmat
                ? OutlinedButton.icon(
                    onPressed: _busy ? null : () => _pay('payme'),
                    icon: const Icon(
                      Icons.account_balance_wallet_rounded,
                      size: 20,
                    ),
                    label: Text(l.payWithPayme),
                  )
                : JzPrimaryButton(
                    label: l.payWithPayme,
                    icon: Icons.account_balance_wallet_rounded,
                    loading: _busy,
                    onPressed: _busy ? null : () => _pay('payme'),
                  ),
          if (Env.hasPayme && Env.hasClick)
            const SizedBox(height: AppSpacing.sm),
          if (Env.hasClick)
            OutlinedButton.icon(
              onPressed: _busy ? null : () => _pay('click'),
              icon: const Icon(Icons.credit_card_rounded, size: 20),
              label: Text(l.payWithClick),
            ),
          const SizedBox(height: AppSpacing.md),
          Text(
            _upgrading ? l.activatesAfterPayment : l.payNote,
            textAlign: TextAlign.center,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildConfirming(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.xl),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          if (_manualOnly)
            Icon(Icons.schedule_rounded, size: 48, color: colors.primary)
          else
            const CircularProgressIndicator(),
          const SizedBox(height: AppSpacing.lg),
          Text(
            _manualOnly ? l.orderStatusPending : l.payConfirmingTitle,
            textAlign: TextAlign.center,
            style: context.text.titleMedium?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            _manualOnly ? l.activatesAfterPayment : l.payConfirmingSubtitle,
            textAlign: TextAlign.center,
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          TextButton(
            onPressed: () => _checkStatus(manual: true),
            child: Text(l.payCheckStatus),
          ),
        ],
      ),
    );
  }

  Widget _buildPaid(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    // A scheduled vacancy is paid for but not live yet — saying "published"
    // would be a lie, and the employer would go looking for it in the feed.
    final scheduledAt = widget.scheduledFor;
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.xl),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          JzFadeSlideIn(
            scaleFrom: 0.86,
            dy: 8,
            child: Icon(
              scheduledAt != null
                  ? Icons.schedule_rounded
                  : Icons.check_circle_rounded,
              size: 72,
              color: colors.primary,
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          Text(
            _upgrading
                ? l.checkoutPaid
                : scheduledAt != null
                ? l.payScheduledTitle
                : l.payPublishedTitle,
            textAlign: TextAlign.center,
            style: context.text.titleLarge?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            _upgrading
                ? (_choice.isPremium
                      ? l.jobHighlightDonePremium
                      : l.jobHighlightDoneBrand)
                : scheduledAt != null
                ? l.payScheduledSubtitle(_fmtDateTime(scheduledAt))
                : l.payPublishedSubtitle,
            textAlign: TextAlign.center,
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(height: AppSpacing.xl),
          JzPrimaryButton(
            label: l.payViewMyJobs,
            onPressed: () => Navigator.of(context).pop(true),
          ),
        ],
      ),
    );
  }
}

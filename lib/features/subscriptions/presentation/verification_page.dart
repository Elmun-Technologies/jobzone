import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../data/subscription_repository.dart';
import '../domain/seeker_plus.dart';

/// The "Tekshirilgan" mark (0119): a seeker asks, the team checks the
/// documents and decides in admin. A plan with `fast_verification` puts the
/// request at the head of the queue; the database sets that, not the app.
/// Twin of the web `/account/verification`.
class VerificationPage extends ConsumerStatefulWidget {
  const VerificationPage({super.key});

  @override
  ConsumerState<VerificationPage> createState() => _VerificationPageState();
}

class _VerificationPageState extends ConsumerState<VerificationPage> {
  bool _busy = false;

  Future<void> _request() async {
    final l = context.l10n;
    setState(() => _busy = true);
    try {
      await ref.read(subscriptionRepositoryProvider).requestVerification();
      if (!mounted) return;
      ref.invalidate(myVerificationProvider);
      showSuccessSnack(context, l.spVerifyRequested);
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final async = ref.watch(myVerificationProvider);
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            JzTopBar(title: l.spVerifyTitle),
            const SizedBox(height: AppSpacing.sm),
            Text(
              l.spVerifySubtitle,
              style: context.text.bodyMedium?.copyWith(
                color: context.colors.textSecondary,
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            async.when(
              loading: () => const JzLoader(),
              error: (_, _) => JzErrorState(
                title: l.errorTitle,
                message: l.errUnknown,
                retryLabel: l.retry,
                onRetry: () => ref.invalidate(myVerificationProvider),
              ),
              data: (v) => _Card(v: v, busy: _busy, onRequest: _request),
            ),
          ],
        ),
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.v, required this.busy, required this.onRequest});

  final WorkerVerification v;
  final bool busy;
  final VoidCallback onRequest;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final muted = context.text.bodySmall?.copyWith(color: colors.textSecondary);
    final title = context.text.titleSmall?.copyWith(
      fontWeight: FontWeight.w700,
    );

    Widget status(IconData icon, Color tint, String head, String body) => Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: tint),
        const SizedBox(width: AppSpacing.md),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(head, style: title),
              const SizedBox(height: AppSpacing.xs),
              Text(body, style: muted),
            ],
          ),
        ),
      ],
    );

    final List<Widget> children = switch (v.status) {
      VerificationStatus.approved => [
        status(
          Icons.verified_outlined,
          colors.textPrimary,
          l.spVerifyApprovedTitle,
          l.spVerifyApprovedBody,
        ),
      ],
      VerificationStatus.pending => [
        status(
          Icons.schedule_rounded,
          colors.textSecondary,
          l.spVerifyPendingTitle,
          l.spVerifyPendingBody(
            v.createdAt == null
                ? '—'
                : DateFormat.yMMMd().format(v.createdAt!.toLocal()),
          ),
        ),
        if (v.priority) ...[
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              Icon(Icons.bolt_rounded, size: 18, color: colors.textPrimary),
              const SizedBox(width: AppSpacing.xs),
              Expanded(child: Text(l.spVerifyPriority, style: title)),
            ],
          ),
        ],
      ],
      _ => [
        if (v.status == VerificationStatus.rejected) ...[
          status(
            Icons.gpp_maybe_outlined,
            colors.danger,
            l.spVerifyRejectedTitle,
            v.note ?? l.spVerifyRejectedBody,
          ),
          const SizedBox(height: AppSpacing.lg),
        ],
        Text(l.spVerifyHowTitle, style: title),
        const SizedBox(height: AppSpacing.sm),
        for (final (i, step) in [
          l.spVerifyHow1,
          l.spVerifyHow2,
          l.spVerifyHow3,
        ].indexed)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.xs),
            child: Text('${i + 1}. $step', style: muted),
          ),
        const SizedBox(height: AppSpacing.md),
        FilledButton(
          onPressed: busy ? null : onRequest,
          child: Text(
            v.status == VerificationStatus.rejected
                ? l.spVerifyRequestAgain
                : l.spVerifyRequest,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        OutlinedButton(
          onPressed: () => context.push(Routes.yourProfile),
          child: Text(l.yourProfile),
        ),
        const SizedBox(height: AppSpacing.sm),
        Text(l.spVerifyFastHint, style: muted),
      ],
    };

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    );
  }
}

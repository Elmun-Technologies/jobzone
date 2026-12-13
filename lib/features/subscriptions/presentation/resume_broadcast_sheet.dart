import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../applications/application/applications_controller.dart';
import '../../jobs/application/jobs_providers.dart';
import '../data/subscription_repository.dart';
import '../domain/seeker_plus.dart';

/// Opens "Send my résumé" (0119 `resume_broadcast`) as a bottom sheet.
Future<void> showResumeBroadcastSheet(BuildContext context) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => const ResumeBroadcastSheet(),
    );

/// One tap applies to up to five of the best-matching open vacancies, as
/// ordinary applications. Without the plan the sheet says what it does and
/// links to the plans. Twin of the web `BroadcastCard`.
class ResumeBroadcastSheet extends ConsumerStatefulWidget {
  const ResumeBroadcastSheet({super.key});

  @override
  ConsumerState<ResumeBroadcastSheet> createState() =>
      _ResumeBroadcastSheetState();
}

class _ResumeBroadcastSheetState extends ConsumerState<ResumeBroadcastSheet> {
  bool _busy = false;

  Future<void> _send() async {
    final l = context.l10n;
    setState(() => _busy = true);
    try {
      final res = await ref
          .read(subscriptionRepositoryProvider)
          .broadcastResume();
      if (!mounted) return;
      ref.invalidate(broadcastQuotaProvider);
      switch (res) {
        case BroadcastSent(:final sent):
          if (sent > 0) {
            ref.invalidate(applicationsControllerProvider);
            ref.invalidate(recommendedJobsProvider);
            showSuccessSnack(context, l.spBroadcastSent(sent));
            Navigator.of(context).pop();
          } else {
            showInfoSnack(context, l.spBroadcastNoneSent);
          }
        case BroadcastLimit(:final limit):
          showInfoSnack(context, l.spBroadcastLimit(limit));
        case BroadcastLocked():
          Navigator.of(context).pop();
          context.push(Routes.plans);
      }
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final quota = ref.watch(broadcastQuotaProvider).value;
    final available = quota?.available ?? false;
    final left = quota?.left;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          0,
          AppSpacing.lg,
          AppSpacing.lg,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Icon(Icons.send_outlined, color: colors.textPrimary),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    l.spBroadcastTitle,
                    style: context.text.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              available ? l.spBroadcastBody : l.spBroadcastLockedBody,
              style: context.text.bodyMedium?.copyWith(
                color: colors.textSecondary,
              ),
            ),
            if (available && left != null) ...[
              const SizedBox(height: AppSpacing.xs),
              Text(
                l.spBroadcastLeft(left),
                style: context.text.bodySmall?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
            ],
            const SizedBox(height: AppSpacing.lg),
            if (quota == null)
              const JzLoader()
            else if (available)
              FilledButton(
                onPressed: _busy || left == 0 ? null : _send,
                child: _busy
                    ? const SizedBox.square(
                        dimension: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(l.spBroadcastAction),
              )
            else
              FilledButton(
                onPressed: () {
                  Navigator.of(context).pop();
                  context.push(Routes.plans);
                },
                child: Text(l.spSeePlans),
              ),
          ],
        ),
      ),
    );
  }
}

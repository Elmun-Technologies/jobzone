import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../data/subscription_repository.dart';
import '../domain/subscription_plan.dart';

/// On a premium vacancy inside its early-access window (0109): only
/// subscribers may apply until [until]. Hidden for a subscriber and once the
/// window has passed — the database is the gate, this only explains it.
class EarlyAccessNotice extends ConsumerWidget {
  const EarlyAccessNotice({super.key, required this.until});

  final DateTime until;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!earlyAccessRunning(until, DateTime.now()) ||
        ref.watch(hasEarlyAccessProvider)) {
      return const SizedBox.shrink();
    }
    final l = context.l10n;
    final colors = context.colors;
    final when = DateFormat('d MMM, HH:mm').format(until.toLocal());
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.warning.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.warning.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.bolt_rounded, size: 18, color: colors.warning),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  l.earlyAccessTitle,
                  style: context.text.titleSmall?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(l.earlyAccessBody(when), style: context.text.bodySmall),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => context.push(Routes.plans),
              child: Text(l.earlyAccessCta),
            ),
          ),
        ],
      ),
    );
  }
}

/// The apply refusal inside the window, with the way to the plans.
void showEarlyAccessSnack(BuildContext context) {
  final l = context.l10n;
  final router = GoRouter.of(context);
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(l.errEarlyAccess),
        action: SnackBarAction(
          label: l.earlyAccessCta,
          onPressed: () => router.push(Routes.plans),
        ),
      ),
    );
}

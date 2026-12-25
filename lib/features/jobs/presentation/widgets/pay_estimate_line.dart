import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../data/pay_estimate_repository.dart';
import '../../domain/job.dart';
import '../../domain/pay_estimate.dart';

/// Under "negotiable": what such work usually pays. [explain] adds whose
/// numbers they are; the vacancy's own page has room for it.
class PayEstimateLine extends ConsumerWidget {
  const PayEstimateLine({super.key, required this.job, this.explain = false});

  final Job job;
  final bool explain;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!wantsPayEstimate(job)) return const SizedBox.shrink();
    final estimate = ref.watch(payEstimateProvider(job.id)).value;
    if (estimate == null) return const SizedBox.shrink();
    final l = context.l10n;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          l.payUsually(estimate.text),
          style: context.text.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
        ),
        if (explain) ...[
          const SizedBox(height: AppSpacing.xxs),
          Text(
            estimate.local
                ? l.payEstimateLocal(estimate.employers)
                : l.payEstimateCountry(estimate.employers),
            style: context.text.bodySmall?.copyWith(
              color: context.colors.textSecondary,
            ),
          ),
        ],
      ],
    );
  }
}

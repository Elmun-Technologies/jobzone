import 'package:flutter/material.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../domain/subscription_plan.dart';
import 'subscription_labels.dart';

/// One line of what a plan gives: a check, the feature, and its monthly
/// limit or "Soon" when the product does not enforce it yet.
class PlanFeatureRow extends StatelessWidget {
  const PlanFeatureRow({
    super.key,
    required this.feature,
    this.previous,
    this.accent,
  });
  final PlanFeature? previous;
  final Color? accent;

  final PlanFeature feature;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final value = planFeatureValue(l, feature);
    final before = previous == null ? null : planFeatureValue(l, previous!);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            Icons.check_circle_rounded,
            size: 18,
            color: feature.live
                ? accent ?? colors.success
                : colors.textSecondary,
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text.rich(
              TextSpan(
                children: [
                  TextSpan(text: planFeatureLabel(l, feature.key)),
                  if (value != null)
                    TextSpan(
                      text: before == null
                          ? ' · $value'
                          : ' · $before → $value',
                      style: TextStyle(color: colors.textSecondary),
                    ),
                ],
              ),
              style: context.text.bodyMedium?.copyWith(
                color: feature.live ? null : colors.textSecondary,
              ),
            ),
          ),
          if (!feature.live) ...[
            const SizedBox(width: AppSpacing.sm),
            PlanBadge(label: l.planSoon, muted: true),
          ],
        ],
      ),
    );
  }
}

class PlanBadge extends StatelessWidget {
  const PlanBadge({super.key, required this.label, this.muted = false});

  final String label;
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: 2,
      ),
      decoration: BoxDecoration(
        color: muted ? colors.chipBackground : colors.primary,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      child: Text(
        label,
        style: context.text.labelSmall?.copyWith(
          color: muted ? colors.textSecondary : colors.onPrimary,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// A tinted box with an icon and one message (switch off, payment pending…).
class PlanNotice extends StatelessWidget {
  const PlanNotice({
    super.key,
    required this.icon,
    required this.text,
    this.warning = false,
  });

  final IconData icon;
  final String text;
  final bool warning;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final accent = warning ? colors.warning : colors.primary;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: accent.withValues(alpha: 0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: accent),
          const SizedBox(width: AppSpacing.sm),
          Expanded(child: Text(text, style: context.text.bodySmall)),
        ],
      ),
    );
  }
}

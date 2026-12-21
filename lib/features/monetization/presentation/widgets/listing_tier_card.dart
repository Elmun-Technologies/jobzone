import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../domain/listing_tier.dart';
import '../../domain/promotion.dart' show formatUzs;

/// A compact, tappable tier card for the tier picker (name · tagline ·
/// price with a radio dot). The full marketing card lives in `tiers_page.dart`.
class ListingTierCard extends StatelessWidget {
  const ListingTierCard({
    super.key,
    required this.info,
    required this.selected,
    required this.onTap,
  });

  final ListingTierInfo info;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final name = switch (info.tier) {
      ListingTier.standard => l.tierStandardName,
      ListingTier.brand => l.tierBrandName,
      ListingTier.premium => l.tierPremiumName,
    };
    final tagline = switch (info.tier) {
      ListingTier.standard => l.tierStandardTagline,
      ListingTier.brand => l.tierBrandTagline,
      ListingTier.premium => l.tierPremiumTagline,
    };
    // The nudge badges from the pricing page, kept on the picker too.
    final badge = switch (info.tier) {
      ListingTier.standard => null,
      ListingTier.brand => l.tierPopular,
      ListingTier.premium => l.tierBestResult,
    };

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.lg),
        decoration: BoxDecoration(
          color: selected ? colors.chipBackground : colors.surface,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(
            color: selected ? colors.primary : colors.border,
            width: selected ? 1.8 : 1,
          ),
        ),
        child: Row(
          children: [
            Icon(
              selected
                  ? Icons.radio_button_checked_rounded
                  : Icons.radio_button_unchecked_rounded,
              color: selected ? colors.primary : colors.textSecondary,
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: AppSpacing.sm,
                    runSpacing: AppSpacing.xs,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(
                        name,
                        style: context.text.titleSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      if (badge != null)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.sm,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: colors.primary,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            badge,
                            style: context.text.labelSmall?.copyWith(
                              color: colors.onPrimary,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    tagline,
                    style: context.text.bodySmall?.copyWith(
                      color: colors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    formatUzs(info.priceUzs),
                    style: context.text.titleSmall?.copyWith(
                      fontWeight: FontWeight.w800,
                      color: colors.primary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../../design_system/design_system.dart';
import '../../../../../localization/l10n_extension.dart';
import '../../../../../core/utils/money.dart';
import '../../../../monetization/domain/promotion.dart' show formatUzs;
import '../../../data/applicants_repository.dart';
import '../../../domain/requirement_match.dart';

String _money(num n, String currency) {
  if (currency.toUpperCase() == 'UZS') return formatUzs(n);
  return '${groupDigits(n)} $currency';
}

/// "Match with your requirements · 2 / 3": one row per requirement the
/// vacancy sets, ticked or crossed from the candidate's résumé. Renders
/// nothing while loading, on error, or when the vacancy sets none.
class RequirementMatchCard extends ConsumerWidget {
  const RequirementMatchCard({
    super.key,
    required this.jobId,
    required this.profileId,
  });

  final String jobId;
  final String profileId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final match = ref
        .watch(applicantMatchProvider((jobId: jobId, profileId: profileId)))
        .value;
    if (match == null || match.total == 0) return const SizedBox.shrink();
    return RequirementMatchView(match: match);
  }
}

/// The card itself, separate from its data so it can be tested directly.
class RequirementMatchView extends StatelessWidget {
  const RequirementMatchView({super.key, required this.match});
  final RequirementMatch match;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      margin: const EdgeInsets.only(top: AppSpacing.xl),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  l.matchTitle,
                  style: context.text.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Text(
                l.matchScore(match.met, match.total),
                style: context.text.titleMedium?.copyWith(
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          for (final row in match.rows)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 22,
                    height: 22,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: row.met
                          ? colors.textPrimary
                          : colors.chipBackground,
                    ),
                    child: Icon(
                      row.met ? Icons.check_rounded : Icons.close_rounded,
                      size: 14,
                      color: row.met ? colors.surface : colors.textSecondary,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          switch (row.key) {
                            MatchKey.skills => l.matchSkills,
                            MatchKey.languages => l.matchLanguages,
                            MatchKey.pay => l.matchPay,
                          },
                          style: context.text.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Text(
                          switch (row.key) {
                            MatchKey.skills => l.matchSkillsDetail(
                              row.have,
                              row.need,
                            ),
                            MatchKey.languages => [
                              l.matchLanguagesDetail(row.have, row.need),
                              if (row.missing.isNotEmpty)
                                row.missing
                                    .map((c) => c.toUpperCase())
                                    .join(', '),
                            ].join(' · '),
                            MatchKey.pay =>
                              row.met
                                  ? l.matchPayMet(
                                      _money(row.want, row.currency),
                                      _money(row.offer, row.currency),
                                    )
                                  : l.matchPayOver(
                                      _money(row.want, row.currency),
                                      _money(row.offer, row.currency),
                                    ),
                          },
                          style: context.text.bodySmall?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: AppSpacing.md),
          Text(
            l.matchNote,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../data/company_claims.dart';

/// "Is this company yours?" beside an employer nobody runs here yet: on its
/// profile and on its vacancies. Twin of the web `ClaimOffer`.
///
/// On an imported vacancy ([onVacancy]) whose advert named no employer there
/// is no profile to take, so the offer is to open one; elsewhere nothing shows.
class CompanyClaimOffer extends ConsumerWidget {
  const CompanyClaimOffer({
    super.key,
    required this.companyId,
    this.onVacancy = false,
  });

  final String companyId;
  final bool onVacancy;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final claimable = ref.watch(canClaimCompanyProvider(companyId)).value;
    if (claimable == null || (!claimable && !onVacancy)) {
      return const SizedBox.shrink();
    }
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            claimable ? l.claimQuestion : l.claimJobQuestion,
            style: context.text.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            claimable ? l.claimOfferHint : l.claimJobHint,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          OutlinedButton(
            onPressed: () => context.push(
              claimable
                  ? Routes.companyClaim(companyId)
                  : Routes.employerOnboard,
            ),
            child: Text(claimable ? l.claimVerify : l.claimOpenProfile),
          ),
        ],
      ),
    );
  }
}

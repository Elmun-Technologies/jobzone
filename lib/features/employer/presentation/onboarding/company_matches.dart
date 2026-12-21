import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../data/company_claims.dart';

class CompanyMatches extends StatelessWidget {
  const CompanyMatches({
    super.key,
    required this.matches,
    required this.onSelect,
  });

  final List<ClaimCompany> matches;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    if (matches.isEmpty) return const SizedBox.shrink();
    final l = context.l10n;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.md),
      child: JzGroup(
        title: l.claimQuestion,
        children: [
          for (final company in matches)
            JzGroupTile(
              icon: Icons.business_outlined,
              label: company.name,
              subtitle: [
                ?company.headquarters,
                ?company.website,
                company.claimable ? l.claimVerify : l.claimTaken,
              ].join('\n'),
              onTap: company.claimable ? () => onSelect(company.id) : null,
            ),
        ],
      ),
    );
  }
}

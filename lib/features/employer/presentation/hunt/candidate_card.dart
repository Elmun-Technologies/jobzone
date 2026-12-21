import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../domain/candidate_hunt.dart';

class CandidateCard extends StatelessWidget {
  const CandidateCard({
    super.key,
    required this.candidate,
    required this.invited,
    required this.sending,
    required this.onInvite,
  });

  final HuntCandidate candidate;
  final bool invited;
  final bool sending;
  final VoidCallback? onInvite;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final l = context.l10n;
    final name = candidate.name ?? l.huntNameFallback;
    return Container(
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
              ExcludeSemantics(
                child: CircleAvatar(
                  backgroundColor: colors.surfaceVariant,
                  foregroundColor: colors.textPrimary,
                  child: Text(name.characters.first.toUpperCase()),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: context.text.titleMedium),
                    if (candidate.headline case final headline?)
                      Text(
                        headline,
                        style: context.text.bodyMedium?.copyWith(
                          color: colors.textSecondary,
                        ),
                      ),
                  ],
                ),
              ),
              if (candidate.verified)
                Tooltip(
                  message: l.applicantFilterVerified,
                  child: const JzTrustBadge(kind: JzTrustKind.worker),
                ),
            ],
          ),
          if (candidate.desiredArea case final area?) ...[
            const SizedBox(height: AppSpacing.sm),
            Text(
              l.huntDesiredArea(area),
              style: context.text.bodySmall?.copyWith(
                color: colors.textSecondary,
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.md),
          Wrap(
            spacing: AppSpacing.xs,
            runSpacing: AppSpacing.xs,
            children: [
              _Reason(l.huntScore(candidate.score), prominent: true),
              if (candidate.location == HuntLocation.districtOrCity)
                _Reason(l.huntDistrict)
              else if (candidate.location == HuntLocation.region)
                _Reason(l.huntRegion),
              if (candidate.roleMatch) _Reason(l.huntRole),
              if (candidate.skillsMatched > 0)
                _Reason(l.huntSkills(candidate.skillsMatched)),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          if (invited)
            Semantics(
              liveRegion: true,
              child: Row(
                children: [
                  Icon(
                    Icons.check_circle_outline_rounded,
                    color: colors.success,
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(child: Text(l.huntInvited)),
                ],
              ),
            )
          else
            Semantics(
              label: name,
              child: JzPrimaryButton(
                label: l.huntInvite,
                onPressed: onInvite,
                icon: Icons.send_outlined,
                hapticOnPress: false,
                loading: sending,
              ),
            ),
        ],
      ),
    );
  }
}

class _Reason extends StatelessWidget {
  const _Reason(this.label, {this.prominent = false});

  final String label;
  final bool prominent;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xs,
      ),
      decoration: BoxDecoration(
        color: prominent ? colors.gold : colors.chipBackground,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        label,
        style: context.text.labelMedium?.copyWith(
          color: prominent ? colors.onGold : colors.textPrimary,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

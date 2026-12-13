import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../../../core/utils/geo.dart';
import '../../../../../design_system/design_system.dart';
import '../../../../../localization/l10n_extension.dart';
import '../../../../applications/presentation/util/status_label.dart';
import '../../../domain/applicant.dart';

/// A row summarising an applicant: avatar, name, headline (or the job they
/// applied for) and a status chip. Used in the per-job list and the inbox.
class ApplicantCard extends StatelessWidget {
  const ApplicantCard({
    super.key,
    required this.applicant,
    required this.onTap,
    this.showJob = false,
  });

  final Applicant applicant;
  final VoidCallback onTap;
  final bool showJob;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final subtitle = showJob ? applicant.jobTitle : applicant.headline;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: colors.surface,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(color: colors.cardBorder),
        ),
        child: Row(
          children: [
            _Avatar(name: applicant.name, url: applicant.avatarUrl),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    applicant.name,
                    style: context.text.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  if (subtitle != null && subtitle.isNotEmpty)
                    Text(
                      subtitle,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  const SizedBox(height: AppSpacing.xs),
                  // Wrap: a long status ("Suhbatga taklif qilindi") and the
                  // distance badge don't fit side by side on a small phone.
                  Wrap(
                    spacing: AppSpacing.sm,
                    runSpacing: AppSpacing.xs,
                    children: [
                      if (applicant.priority) const _PriorityBadge(),
                      _StatusPill(applicant: applicant),
                      if (applicant.distanceKm != null)
                        _DistanceBadge(km: applicant.distanceKm!),
                    ],
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: colors.textSecondary),
          ],
        ),
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.applicant});
  final Applicant applicant;

  @override
  Widget build(BuildContext context) {
    final color = applicationStatusColor(context, applicant.status);
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: 2,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        applicationStatusLabel(context, applicant.status),
        style: context.text.labelSmall?.copyWith(
          color: color,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// "Priority": the seeker applied on a plan with application priority (0115),
/// which is why the card sits at the top of the job's list.
class _PriorityBadge extends StatelessWidget {
  const _PriorityBadge();

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Tooltip(
      message: context.l10n.applicantPriorityHint,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.sm,
          vertical: 2,
        ),
        decoration: BoxDecoration(
          color: colors.primary.withValues(alpha: 0.18),
          borderRadius: BorderRadius.circular(AppRadius.sm),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.arrow_upward_rounded,
              size: 12,
              color: colors.textPrimary,
            ),
            const SizedBox(width: 2),
            Text(
              context.l10n.applicantPriority,
              style: context.text.labelSmall?.copyWith(
                color: colors.textPrimary,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Commute distance candidate → job, shown next to the status pill.
class _DistanceBadge extends StatelessWidget {
  const _DistanceBadge({required this.km});
  final double km;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.location_on_outlined, size: 14, color: colors.textSecondary),
        const SizedBox(width: 2),
        Flexible(
          child: Text(
            context.l10n.kmAway(formatKm(km)),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: context.text.labelSmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ),
      ],
    );
  }
}

class _Avatar extends StatelessWidget {
  const _Avatar({required this.name, this.url});
  final String name;
  final String? url;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final letter = name.isEmpty ? '?' : name.substring(0, 1).toUpperCase();
    final fallback = Container(
      color: colors.surfaceVariant,
      alignment: Alignment.center,
      child: Text(
        letter,
        style: context.text.titleMedium?.copyWith(
          color: colors.primary,
          fontWeight: FontWeight.w800,
        ),
      ),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: SizedBox(
        width: 48,
        height: 48,
        child: (url == null || url!.isEmpty)
            ? fallback
            : CachedNetworkImage(
                imageUrl: url!,
                fit: BoxFit.cover,
                errorWidget: (_, _, _) => fallback,
              ),
      ),
    );
  }
}

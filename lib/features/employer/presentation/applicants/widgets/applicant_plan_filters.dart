import 'package:flutter/material.dart';

import '../../../../../design_system/design_system.dart';
import '../../../../../localization/l10n_extension.dart';
import '../../../domain/applicant_filters.dart';

/// The plan's applicant filters and screening sort (migration 0117), a
/// scrollable chip row under the sort bar. The database decides what the
/// plan includes: with [filtersAvailable] / [sortAvailable] false the chips
/// show a lock and [onLocked] opens the employer plans.
class ApplicantPlanFilters extends StatelessWidget {
  const ApplicantPlanFilters({
    super.key,
    required this.filters,
    required this.onFilters,
    required this.screeningSort,
    required this.onScreeningSort,
    required this.filtersAvailable,
    required this.sortAvailable,
    required this.hasQuestions,
    required this.onLocked,
  });

  final Set<ApplicantFilter> filters;
  final ValueChanged<Set<ApplicantFilter>> onFilters;
  final bool screeningSort;
  final ValueChanged<bool> onScreeningSort;
  final bool filtersAvailable;
  final bool sortAvailable;
  final bool hasQuestions;
  final VoidCallback onLocked;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    String label(ApplicantFilter f) => switch (f) {
      ApplicantFilter.verified => l.applicantFilterVerified,
      ApplicantFilter.experienced => l.applicantFilterExperienced,
      ApplicantFilter.certified => l.applicantFilterCertified,
    };
    final anyLocked = !filtersAvailable || (hasQuestions && !sortAvailable);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (final f in ApplicantFilter.values) ...[
                _Chip(
                  label: label(f),
                  selected: filters.contains(f),
                  locked: !filtersAvailable,
                  onTap: !filtersAvailable
                      ? onLocked
                      : () => onFilters(
                          filters.contains(f)
                              ? ({...filters}..remove(f))
                              : {...filters, f},
                        ),
                ),
                const SizedBox(width: AppSpacing.xs),
              ],
              if (hasQuestions)
                _Chip(
                  label: l.applicantSortScreening,
                  icon: Icons.sort_rounded,
                  selected: screeningSort,
                  locked: !sortAvailable,
                  onTap: !sortAvailable
                      ? onLocked
                      : () => onScreeningSort(!screeningSort),
                ),
            ],
          ),
        ),
        if (anyLocked) ...[
          const SizedBox(height: AppSpacing.xs),
          InkWell(
            onTap: onLocked,
            child: JzTapTarget(
              child: Text(
                '${l.applicantFiltersLocked} →',
                style: context.text.labelMedium?.copyWith(
                  color: context.colors.primary,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({
    required this.label,
    required this.selected,
    required this.locked,
    required this.onTap,
    this.icon,
  });

  final String label;
  final bool selected;
  final bool locked;
  final VoidCallback onTap;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final on = selected && !locked;
    final fg = locked
        ? colors.textSecondary
        : on
        ? colors.primary
        : colors.textPrimary;
    return Semantics(
      button: true,
      selected: on,
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.sm,
            vertical: 6,
          ),
          decoration: BoxDecoration(
            color: on ? colors.primary.withValues(alpha: 0.1) : colors.surface,
            borderRadius: BorderRadius.circular(AppRadius.pill),
            border: Border.all(color: on ? colors.primary : colors.border),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (locked || icon != null) ...[
                Icon(
                  locked ? Icons.lock_outline_rounded : icon,
                  size: 14,
                  color: fg,
                ),
                const SizedBox(width: 4),
              ],
              Text(
                label,
                style: context.text.labelMedium?.copyWith(
                  color: fg,
                  fontWeight: on ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

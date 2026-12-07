import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../companies/domain/company.dart';

/// The employer's first steps, in order, each with why it matters: company,
/// logo, about, first vacancy. Every tick comes from real data, so the card
/// disappears by itself once all are done.
class GettingStartedCard extends StatelessWidget {
  const GettingStartedCard({
    super.key,
    required this.company,
    required this.hasPublished,
  });

  final Company company;
  final bool hasPublished;

  static bool isComplete(Company company, {required bool hasPublished}) =>
      (company.logoUrl?.isNotEmpty ?? false) &&
      (company.about?.trim().isNotEmpty ?? false) &&
      hasPublished;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    void editCompany() =>
        context.push(Routes.employerCompanyEdit, extra: company);
    final items = [
      (l.empStartCompany, null, true, null),
      (
        l.empStartLogo,
        l.empStartLogoWhy,
        company.logoUrl?.isNotEmpty ?? false,
        editCompany,
      ),
      (
        l.empStartAbout,
        l.empStartAboutWhy,
        company.about?.trim().isNotEmpty ?? false,
        editCompany,
      ),
      (
        l.empStartPost,
        l.empStartPostWhy,
        hasPublished,
        () => context.push(Routes.employerPostJob),
      ),
    ];
    final done = items.where((i) => i.$3).length;
    final nextIndex = items.indexWhere((i) => !i.$3);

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
              Expanded(
                child: Text(
                  l.empStartTitle,
                  style: context.text.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Text(
                l.empStartProgress(done, items.length),
                style: context.text.bodySmall?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          ClipRRect(
            borderRadius: BorderRadius.circular(AppRadius.pill),
            child: LinearProgressIndicator(
              value: done / items.length,
              minHeight: 6,
              backgroundColor: colors.chipBackground,
              color: colors.textPrimary,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          for (final (i, (title, why, isDone, onTap)) in items.indexed)
            InkWell(
              borderRadius: BorderRadius.circular(AppRadius.md),
              onTap: isDone ? null : onTap,
              child: Container(
                margin: const EdgeInsets.only(top: AppSpacing.xs),
                padding: const EdgeInsets.all(AppSpacing.sm),
                decoration: BoxDecoration(
                  color: i == nextIndex ? colors.surfaceVariant : null,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 26,
                      height: 26,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        // Done steps go quiet (a grey tick); only the next
                        // step is filled, in ink.
                        color: isDone
                            ? colors.chipBackground
                            : i == nextIndex
                            ? JzColors.brandInk
                            : colors.chipBackground,
                      ),
                      child: isDone
                          ? Icon(
                              Icons.check_rounded,
                              size: 16,
                              color: colors.textPrimary,
                            )
                          : Text(
                              '${i + 1}',
                              style: context.text.labelMedium?.copyWith(
                                fontWeight: FontWeight.w800,
                                color: i == nextIndex
                                    ? Colors.white
                                    : colors.textSecondary,
                              ),
                            ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: context.text.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                              color: isDone ? colors.textSecondary : null,
                              decoration: isDone
                                  ? TextDecoration.lineThrough
                                  : null,
                            ),
                          ),
                          if (!isDone && why != null)
                            Text(
                              why,
                              style: context.text.bodySmall?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (!isDone)
                      Icon(
                        Icons.chevron_right_rounded,
                        color: colors.textSecondary,
                      ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

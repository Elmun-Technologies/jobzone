import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/feedback/app_feedback.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../application/search_controller.dart';

/// Compact enough to keep a way back in reach above the keyboard and map.
class SearchEmpty extends ConsumerWidget {
  const SearchEmpty({super.key, this.onClearQuery});

  final VoidCallback? onClearQuery;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    ref.watch(searchControllerProvider);
    final ctrl = ref.read(searchControllerProvider.notifier);
    final typed = ctrl.filters.query.trim().isNotEmpty;
    final daily = ctrl.filters.isDaily;
    final filtered = ctrl.filters.activeCount > (daily ? 1 : 0);
    final canWiden = typed || filtered;
    return Padding(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            canWiden ? Icons.search_off_rounded : Icons.work_outline_rounded,
            size: 32,
            color: context.colors.textSecondary,
          ),
          const SizedBox(height: AppSpacing.sm),
          Semantics(
            liveRegion: true,
            child: Text(
              canWiden
                  ? l.noResultsTitle
                  : daily
                  ? l.jobsDailyEmpty
                  : l.launchEmptyTitle,
              style: context.text.titleMedium,
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            canWiden
                ? l.noResultsBody
                : daily
                ? l.jobsDailyNote
                : l.launchEmptyBody,
            style: context.text.bodyMedium?.copyWith(
              color: context.colors.textSecondary,
            ),
            textAlign: TextAlign.center,
          ),
          if (canWiden || daily) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              alignment: WrapAlignment.center,
              spacing: AppSpacing.sm,
              children: [
                if (daily)
                  ActionChip(
                    avatar: const Icon(Icons.work_outline_rounded, size: 18),
                    label: Text(l.jobsRegular),
                    onPressed: () {
                      AppFeedback.select();
                      ctrl.applyFilters(ctrl.filters.withDailyPay(false));
                    },
                  ),
                if (filtered)
                  ActionChip(
                    avatar: const Icon(Icons.filter_alt_off_rounded, size: 18),
                    label: Text(l.searchClearFilters),
                    onPressed: () {
                      AppFeedback.select();
                      ctrl.clearFacets();
                    },
                  ),
                if (typed)
                  ActionChip(
                    avatar: const Icon(Icons.close_rounded, size: 18),
                    label: Text(l.searchClearQuery),
                    onPressed: () {
                      AppFeedback.select();
                      if (onClearQuery != null) {
                        onClearQuery!();
                      } else {
                        ctrl.setQuery('');
                      }
                    },
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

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
    final filtered = ctrl.filters.activeCount > 0;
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
              canWiden ? l.noResultsTitle : l.launchEmptyTitle,
              style: context.text.titleMedium,
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            canWiden ? l.noResultsBody : l.launchEmptyBody,
            style: context.text.bodyMedium?.copyWith(
              color: context.colors.textSecondary,
            ),
            textAlign: TextAlign.center,
          ),
          if (canWiden) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              alignment: WrapAlignment.center,
              spacing: AppSpacing.sm,
              children: [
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

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../search/domain/job_collection.dart';
import '../../../search/presentation/job_collection_label.dart';

/// Horizontal row of apna-style "quick find" cards. Tapping one opens a
/// pre-filtered results list ([CollectionResultsPage]) so seekers reach the
/// right jobs in one tap instead of configuring filters.
class JobCollectionsRow extends StatelessWidget {
  const JobCollectionsRow({super.key});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 112,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: JobCollection.values.length,
        separatorBuilder: (_, _) => const SizedBox(width: AppSpacing.md),
        itemBuilder: (_, i) {
          final c = JobCollection.values[i];
          return _CollectionCard(
            collection: c,
            onTap: () => context.push(Routes.collection(c.key)),
          );
        },
      ),
    );
  }
}

class _CollectionCard extends StatelessWidget {
  const _CollectionCard({required this.collection, required this.onTap});

  final JobCollection collection;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    // A lifted charcoal tile: the shortcut's name top-left, its glyph in a
    // volt-tinted disc bottom-right — the quick-action pattern of the
    // strongest local apps, without the toy-box pastels.
    final colors = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final ink = dark ? colors.accent : colors.textPrimary;
    return SizedBox(
      width: 156,
      child: Material(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Stack(
              children: [
                Text(
                  collection.label(context),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.text.titleSmall?.copyWith(height: 1.25),
                ),
                Align(
                  alignment: Alignment.bottomRight,
                  child: Container(
                    width: 44,
                    height: 44,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: ink.withValues(alpha: 0.12),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(collection.icon, color: ink, size: 22),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

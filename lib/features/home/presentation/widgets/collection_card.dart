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
      height: 116,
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
    // One quiet tile for every collection: white, a hairline, an ink icon.
    // Per-collection pastel tints read as a toy box next to the job cards.
    final colors = context.colors;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 108,
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: colors.surface,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(color: colors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 36,
              height: 36,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: colors.surfaceVariant,
                borderRadius: BorderRadius.circular(AppRadius.sm),
              ),
              child: Icon(collection.icon, color: colors.textPrimary, size: 20),
            ),
            const Spacer(),
            Text(
              collection.label(context),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: context.text.labelMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

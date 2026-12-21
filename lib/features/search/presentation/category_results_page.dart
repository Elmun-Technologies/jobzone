import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../geo/application/local_area_controller.dart';
import '../../geo/presentation/local_area_picker.dart';
import '../../jobs/data/categories_repository.dart';
import '../../jobs/data/jobs_repository_impl.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/presentation/category_label.dart';
import '../../jobs/presentation/widgets/job_card.dart';

/// Open vacancies grouped by category, with counts and emoji — powers the Home
/// "browse by category" cards. Computed from the open-job feed and sorted by
/// count (desc). Area preference changes order, so counts stay nationwide.
final categoryCountsProvider =
    FutureProvider<List<({String name, int count, String emoji})>>((ref) async {
      final counts = await ref.read(jobsRepositoryProvider).categoryCounts();
      final nameToEmoji = {
        for (final c in CategoriesRepository.seed) c.name: c.emoji,
      };
      final list =
          counts.entries
              .map(
                (e) => (
                  name: e.key,
                  count: e.value,
                  emoji: nameToEmoji[e.key] ?? JobCategory.emojiFor(e.key),
                ),
              )
              .toList()
            ..sort((a, b) => b.count.compareTo(a.count));
      return list;
    });

/// Query the chosen category before the local feed's page limit.
final categoryJobsProvider = FutureProvider.family<List<Job>, String>((
  ref,
  name,
) async {
  return ref
      .watch(jobsRepositoryProvider)
      .byCategory(name, area: ref.watch(localAreaProvider));
});

/// Titled results list for a category, reached from the Home category cards.
class CategoryResultsPage extends ConsumerWidget {
  const CategoryResultsPage({super.key, required this.category});

  final String category;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final jobsAsync = ref.watch(categoryJobsProvider(category));

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: localizedCategory(l, name: category)),
            ),
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              child: LocalAreaPicker(),
            ),
            Expanded(
              child: jobsAsync.when(
                loading: () => const JobListSkeleton(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(categoryJobsProvider(category)),
                ),
                data: (jobs) => jobs.isEmpty
                    ? JzEmptyState(
                        icon: Icons.work_outline_rounded,
                        title: l.noJobsTitle,
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.all(AppSpacing.lg),
                        itemCount: jobs.length,
                        separatorBuilder: (_, _) =>
                            const SizedBox(height: AppSpacing.md),
                        itemBuilder: (_, i) => JobCard(job: jobs[i]),
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

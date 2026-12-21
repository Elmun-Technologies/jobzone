import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../feed/application/for_you_providers.dart';
import '../../../jobs/application/dismissed_controller.dart';
import '../../../jobs/domain/job.dart';
import '../../../jobs/presentation/category_label.dart';
import '../../../jobs/presentation/widgets/job_card.dart';

/// One stable selection per visit. The last selection remains interactive
/// while loading. Dismissing a job preserves the other cards' order.
class ForYouSection extends ConsumerWidget {
  const ForYouSection({super.key, required this.onRefresh});

  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final feed = ref.watch(forYouJobsProvider);
    final draw = feed.value ?? const <Job>[];
    final hidden =
        ref.watch(dismissedControllerProvider).value ?? const <String>{};
    final jobs = draw.where((job) => !hidden.contains(job.id)).toList();
    final leadCategory = jobs.firstOrNull?.categoryName;
    final reduced = MediaQuery.disableAnimationsOf(context);
    final loading = feed.isLoading;
    final error = feed.hasError && !loading;

    Future<void> refresh() async {
      await onRefresh();
      if (!context.mounted || jobs.isEmpty) return;
      final next = ref.read(forYouJobsProvider).asData?.value;
      if (next == null || next.isEmpty) return;
      final previous = jobs.map((j) => j.id).toSet();
      if (next.every((j) => previous.contains(j.id))) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(l.forYouNoOther)));
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: AppSpacing.sm,
          children: [
            Text(l.forYouTitle, style: context.text.headlineSmall),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: colors.accent,
                foregroundColor: colors.onGold,
                minimumSize: const Size(0, 48),
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
              ),
              icon: Icon(
                error ? Icons.refresh_rounded : Icons.shuffle_rounded,
                size: 19,
              ),
              label: Text(error ? l.retry : l.forYouRefresh),
              onPressed: loading ? null : refresh,
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.xs),
        Semantics(
          liveRegion: true,
          child: Text(
            loading
                ? l.forYouRefreshing
                : error
                ? (jobs.isEmpty ? l.errUnknown : l.forYouRefreshError)
                : l.forYouSubtitle,
            style: context.text.bodySmall?.copyWith(
              color: error ? colors.danger : colors.textSecondary,
              height: 1.4,
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        if (jobs.isNotEmpty) ...[
          AnimatedSwitcher(
            duration: reduced
                ? Duration.zero
                : const Duration(milliseconds: 240),
            switchInCurve: Curves.easeOutCubic,
            switchOutCurve: Curves.easeInCubic,
            transitionBuilder: _transition,
            child: JobCardCarousel(
              key: ValueKey(draw.map((j) => j.id).join(',')),
              jobs: jobs,
              cardWidth: (MediaQuery.sizeOf(context).width - 52).clamp(
                240.0,
                320.0,
              ),
            ),
          ),
          if (leadCategory != null && leadCategory.trim().isNotEmpty)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton.icon(
                iconAlignment: IconAlignment.end,
                onPressed: () =>
                    context.push(Routes.categoryResults(leadCategory)),
                label: Text(
                  l.forYouCategory(localizedCategory(l, name: leadCategory)),
                ),
                icon: const Icon(Icons.arrow_forward_rounded, size: 18),
              ),
            ),
        ] else if (loading)
          const SizedBox(height: 220, child: JobCardSkeleton())
        else if (!error)
          Text(l.noJobsTitle),
      ],
    );
  }

  static Widget _transition(Widget child, Animation<double> animation) {
    return FadeTransition(
      opacity: animation,
      child: SlideTransition(
        position: Tween<Offset>(
          begin: const Offset(.04, 0),
          end: Offset.zero,
        ).animate(animation),
        child: child,
      ),
    );
  }
}

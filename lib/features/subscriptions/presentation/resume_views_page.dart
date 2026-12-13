import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../data/subscription_repository.dart';
import '../domain/subscription_plan.dart';

/// "Who viewed my résumé" (0115). Every seeker sees how many companies
/// opened their résumé in 30 days; the names open on a plan with
/// `resume_views` (everyone while subscriptions are off). Twin of the web
/// `/account/resume-views`.
class ResumeViewsPage extends ConsumerWidget {
  const ResumeViewsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final async = ref.watch(resumeViewsProvider);
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.resumeViewsTitle),
            ),
            Expanded(
              child: async.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(resumeViewsProvider),
                ),
                data: (state) => RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(resumeViewsProvider);
                    await ref.read(resumeViewsProvider.future);
                  },
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.lg,
                      0,
                      AppSpacing.lg,
                      AppSpacing.xl,
                    ),
                    children: [
                      Text(
                        l.resumeViewsSubtitle,
                        style: context.text.bodyMedium?.copyWith(
                          color: context.colors.textSecondary,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      _CountCard(count: state.count),
                      const SizedBox(height: AppSpacing.lg),
                      if (state.viewers == null)
                        _Locked(count: state.count)
                      else if (state.viewers!.isEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: AppSpacing.xl),
                          child: JzEmptyState(
                            icon: Icons.visibility_outlined,
                            title: l.resumeViewsEmptyTitle,
                            message: l.resumeViewsEmptyBody,
                          ),
                        )
                      else
                        for (final v in state.viewers!) _ViewerRow(viewer: v),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CountCard extends StatelessWidget {
  const _CountCard({required this.count});
  final int count;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.cardBorder),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: colors.primary.withValues(alpha: 0.18),
            child: Icon(Icons.visibility_outlined, color: colors.textPrimary),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '$count',
                  style: context.text.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  context.l10n.resumeViewsCount(count),
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Locked extends StatelessWidget {
  const _Locked({required this.count});
  final int count;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: colors.border),
      ),
      child: Column(
        children: [
          Icon(Icons.lock_outline_rounded, color: colors.textSecondary),
          const SizedBox(height: AppSpacing.sm),
          Text(
            count > 0
                ? l.resumeViewsLockedTitle(count)
                : l.resumeViewsLockedTitleNone,
            textAlign: TextAlign.center,
            style: context.text.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            l.resumeViewsLockedBody,
            textAlign: TextAlign.center,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          FilledButton(
            onPressed: () => context.push(Routes.plans),
            child: Text(l.resumeViewsLockedCta),
          ),
        ],
      ),
    );
  }
}

class _ViewerRow extends StatelessWidget {
  const _ViewerRow({required this.viewer});
  final ResumeViewer viewer;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final when = DateFormat.yMMMd().format(viewer.viewedAt.toLocal());
    return ListTile(
      contentPadding: EdgeInsets.zero,
      onTap: () => context.push(Routes.companyDetails(viewer.companyId)),
      leading: ClipRRect(
        borderRadius: BorderRadius.circular(AppRadius.sm),
        child: SizedBox.square(
          dimension: 40,
          child: viewer.logoUrl == null
              ? ColoredBox(
                  color: colors.border,
                  child: Icon(
                    Icons.business_outlined,
                    size: 20,
                    color: colors.textSecondary,
                  ),
                )
              : CachedNetworkImage(
                  imageUrl: viewer.logoUrl!,
                  fit: BoxFit.cover,
                ),
        ),
      ),
      title: Text(
        viewer.companyName,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: context.text.titleSmall?.copyWith(fontWeight: FontWeight.w600),
      ),
      subtitle: Text(
        [
          l.resumeViewsViewedOn(when),
          if (viewer.views > 1) l.resumeViewsTimes(viewer.views),
        ].join(' · '),
        style: context.text.bodySmall?.copyWith(color: colors.textSecondary),
      ),
    );
  }
}

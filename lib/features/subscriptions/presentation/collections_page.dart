import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/generated/app_localizations.dart';
import '../../../localization/l10n_extension.dart';
import '../../jobs/presentation/widgets/job_card.dart';
import '../data/subscription_repository.dart';
import '../domain/seeker_plus.dart';

/// The collection's name, one per key of [kCollectionKeys].
String collectionLabel(AppLocalizations l, String key) => switch (key) {
  'high_pay' => l.spColHighPay,
  'premium_employers' => l.spColPremiumEmployers,
  'drivers' => l.spColDrivers,
  'no_experience' => l.spColNoExperience,
  _ => l.spColWomenFriendly,
};

/// Premium collections (0119): ready-made sets of open vacancies on a plan
/// with `premium_collections` (everyone while subscriptions are off). Every
/// vacancy in them is in the ordinary feed too. Twin of the web
/// `/account/collections`.
class CollectionsPage extends ConsumerStatefulWidget {
  const CollectionsPage({super.key});

  @override
  ConsumerState<CollectionsPage> createState() => _CollectionsPageState();
}

class _CollectionsPageState extends ConsumerState<CollectionsPage> {
  String _key = kCollectionKeys.first;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final async = ref.watch(collectionJobsProvider(_key));
    return Scaffold(
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.spCollectionsTitle),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              child: Text(
                l.spCollectionsSubtitle,
                style: context.text.bodyMedium?.copyWith(
                  color: context.colors.textSecondary,
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            SizedBox(
              height: 44,
              child: ListView.separated(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                scrollDirection: Axis.horizontal,
                itemCount: kCollectionKeys.length,
                separatorBuilder: (_, _) =>
                    const SizedBox(width: AppSpacing.sm),
                itemBuilder: (_, i) {
                  final k = kCollectionKeys[i];
                  return ChoiceChip(
                    label: Text(collectionLabel(l, k)),
                    selected: k == _key,
                    onSelected: (_) => setState(() => _key = k),
                  );
                },
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Expanded(
              child: async.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () => ref.invalidate(collectionJobsProvider(_key)),
                ),
                data: (jobs) {
                  if (jobs == null) return const _Locked();
                  if (jobs.isEmpty) {
                    return JzEmptyState(
                      icon: Icons.layers_outlined,
                      title: l.spCollectionsEmptyTitle,
                      message: l.spCollectionsEmptyBody,
                    );
                  }
                  return RefreshIndicator(
                    onRefresh: () async {
                      ref.invalidate(collectionJobsProvider(_key));
                      await ref.read(collectionJobsProvider(_key).future);
                    },
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.lg,
                        0,
                        AppSpacing.lg,
                        AppSpacing.xl,
                      ),
                      itemCount: jobs.length,
                      separatorBuilder: (_, _) =>
                          const SizedBox(height: AppSpacing.md),
                      itemBuilder: (_, i) => JobCard(job: jobs[i]),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Locked extends StatelessWidget {
  const _Locked();

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.lg),
      children: [
        Container(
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
                l.spCollectionsLockedTitle,
                textAlign: TextAlign.center,
                style: context.text.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                l.spCollectionsLockedBody,
                textAlign: TextAlign.center,
                style: context.text.bodySmall?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              FilledButton(
                onPressed: () => context.push(Routes.plans),
                child: Text(l.spSeePlans),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

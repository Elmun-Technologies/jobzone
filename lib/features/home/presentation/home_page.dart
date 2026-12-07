import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/utils/uz_geo.dart';
import '../../../shared/widgets/jz_map/jz_map.dart';
import '../../feed/application/for_you_providers.dart';
import '../../jobs/application/jobs_providers.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/presentation/category_label.dart';
import '../../jobs/presentation/category_photo.dart';
import '../../jobs/presentation/widgets/job_card.dart';
import '../../notifications/application/notifications_providers.dart';
import '../../profile/data/profile_repository.dart';
import '../../search/presentation/category_results_page.dart';
import 'widgets/collection_card.dart';

class HomePage extends ConsumerWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final forYou = ref.watch(forYouJobsProvider);
    final recent = ref.watch(recentJobsProvider);
    // Loaded, and not one open vacancy anywhere (launch week). Then the
    // shortcuts, the map and two "no vacancies" boxes would all be empty
    // promises — one honest card replaces them.
    final marketEmpty = recent.hasValue && recent.value!.isEmpty;

    return Scaffold(
      body: RefreshIndicator(
        onRefresh: () async {
          // A pull is a new visit: a fresh draw of "For you".
          ref.read(feedSeedProvider.notifier).next();
          ref.invalidate(forYouPoolProvider);
          ref.invalidate(recentJobsProvider);
          ref.invalidate(recommendedJobsProvider);
          await ref.read(recentJobsProvider.future);
        },
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            // Staggered entrance: header → map → sections. One-shot (Home
            // lives in the shell's IndexedStack, so it plays once per launch).
            const JzFadeSlideIn(dy: 10, child: _HomeHeader()),
            const SizedBox(height: AppSpacing.xl),
            // Trades as photo cards: the fastest way in for someone who
            // thinks "I'm a driver", not "I'll type a query".
            const JzFadeSlideIn(
              delay: Duration(milliseconds: 80),
              child: _BrowseByCategory(),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                0,
                AppSpacing.lg,
                AppSpacing.lg,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (marketEmpty) ...[
                    const _LaunchCard(),
                    const SizedBox(height: AppSpacing.xl),
                    const _TelegramBanner(),
                  ] else ...[
                    SectionHeader(title: l.quickFindTitle),
                    const SizedBox(height: AppSpacing.md),
                    const JobCollectionsRow(),
                    const SizedBox(height: AppSpacing.xl),
                    const _HomeMapPreview(),
                    const SizedBox(height: AppSpacing.xl),
                    const _RecommendedForYou(),
                    // "Siz uchun": ranked by interest, distance and freshness,
                    // reshuffled every visit (feed/domain/for_you.dart).
                    SectionHeader(
                      title: l.forYouTitle,
                      actionLabel: l.seeAll,
                      onAction: () => context.push(Routes.suggestedJobs),
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      l.forYouSubtitle,
                      style: context.text.bodySmall?.copyWith(
                        color: context.colors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    forYou.when(
                      loading: () => SizedBox(
                        height: 220,
                        child: Shimmer(
                          child: ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: 3,
                            separatorBuilder: (_, _) =>
                                const SizedBox(width: AppSpacing.md),
                            itemBuilder: (_, _) =>
                                const JobCardSkeleton(width: 300),
                          ),
                        ),
                      ),
                      error: (_, _) => SizedBox(
                        height: 220,
                        child: _ErrorBox(
                          message: l.errUnknown,
                          onRetry: () => ref.invalidate(forYouPoolProvider),
                        ),
                      ),
                      data: (jobs) => jobs.isEmpty
                          ? SizedBox(
                              height: 220,
                              child: _EmptyBox(message: l.noJobsTitle),
                            )
                          // Keyed by the draw, so a new visit's order fades in
                          // rather than snapping.
                          : AnimatedSwitcher(
                              duration: const Duration(milliseconds: 320),
                              child: JobCardCarousel(
                                key: ValueKey(jobs.map((j) => j.id).join()),
                                jobs: jobs,
                              ),
                            ),
                    ),
                    const SizedBox(height: AppSpacing.xl),
                    const _TelegramBanner(),
                    const SizedBox(height: AppSpacing.xl),
                    SectionHeader(
                      title: l.recentJobs,
                      actionLabel: l.seeAll,
                      onAction: () => context.push(Routes.recentJobs),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    recent.when(
                      loading: () => const JobListSkeleton(
                        count: 3,
                        padding: EdgeInsets.zero,
                      ),
                      error: (_, _) => _ErrorBox(
                        message: l.errUnknown,
                        onRetry: () => ref.invalidate(recentJobsProvider),
                      ),
                      data: (jobs) => jobs.isEmpty
                          ? _EmptyBox(message: l.noJobsTitle)
                          : _RecentSection(jobs: jobs),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HomeHeader extends ConsumerWidget {
  const _HomeHeader();

  static String _group(int n) => n.toString().replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => ' ',
  );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final unread = ref.watch(unreadNotificationsCountProvider);
    final profile = ref.watch(currentProfileProvider).value;
    final location = (profile?.locationText.isNotEmpty ?? false)
        ? profile!.locationText
        : l.homeLocationDefault;
    final cats = ref.watch(categoryCountsProvider).value;
    final total = cats?.fold<int>(0, (sum, c) => sum + c.count);
    final topPad = MediaQuery.of(context).padding.top;

    return Stack(
      children: [
        // The canvas's one light source: a soft volt glow behind the figure.
        Positioned(
          top: -160,
          right: -140,
          width: 360,
          height: 360,
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  colors: [
                    colors.accent.withValues(alpha: 0.14),
                    colors.accent.withValues(alpha: 0),
                  ],
                ),
              ),
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(
            AppSpacing.lg,
            topPad + AppSpacing.md,
            AppSpacing.lg,
            0,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: Image.asset(
                      'assets/icon/icon.png',
                      width: 40,
                      height: 40,
                      errorBuilder: (context, _, _) => Container(
                        width: 40,
                        height: 40,
                        color: context.colors.accent,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Semantics(
                      button: true,
                      label: l.locationLabel,
                      child: InkWell(
                        onTap: () =>
                            context.push('${Routes.permLocationManual}?pick=1'),
                        borderRadius: BorderRadius.circular(AppRadius.sm),
                        child: JzTapTarget(
                          alignment: AlignmentDirectional.centerStart,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l.locationLabel,
                                style: context.text.labelSmall?.copyWith(
                                  color: colors.textSecondary,
                                ),
                              ),
                              Row(
                                children: [
                                  Flexible(
                                    child: Text(
                                      location,
                                      style: context.text.titleSmall,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  Icon(
                                    Icons.keyboard_arrow_down_rounded,
                                    color: colors.textSecondary,
                                    size: 18,
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                  Stack(
                    clipBehavior: Clip.none,
                    children: [
                      JzCircleButton(
                        icon: Icons.notifications_none_rounded,
                        semanticLabel: unread > 0
                            ? '${l.notifications} ($unread)'
                            : l.notifications,
                        onTap: () => context.push(Routes.notifications),
                      ),
                      if (unread > 0)
                        Positioned(
                          right: 0,
                          top: -2,
                          child: Container(
                            constraints: const BoxConstraints(minWidth: 20),
                            height: 20,
                            padding: const EdgeInsets.symmetric(horizontal: 5),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: colors.danger,
                              borderRadius: BorderRadius.circular(
                                AppRadius.pill,
                              ),
                              border: Border.all(
                                color: colors.background,
                                width: 2,
                              ),
                            ),
                            child: Text(
                              unread > 99 ? '99+' : '$unread',
                              style: context.text.labelSmall?.copyWith(
                                color: Colors.white,
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.xl),
              // The live figure: how many vacancies are open right now.
              Row(
                children: [
                  JzPulse(
                    child: Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: colors.accent,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Flexible(
                    child: Text(
                      l.homeOpenNow,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.text.bodyMedium?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.xs),
              SizedBox(
                height: 56,
                child: total == null
                    ? const SizedBox.shrink()
                    : TweenAnimationBuilder<double>(
                        tween: Tween(begin: 0, end: total.toDouble()),
                        duration: const Duration(milliseconds: 1100),
                        curve: Curves.easeOutCubic,
                        builder: (context, v, _) => Text(
                          _group(v.round()),
                          style: context.text.displayLarge?.copyWith(
                            fontSize: 52,
                            height: 1.05,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ),
              ),
              const SizedBox(height: AppSpacing.lg),
              Row(
                children: [
                  Expanded(
                    child: Semantics(
                      button: true,
                      label: l.search,
                      child: Material(
                        color: colors.surfaceVariant,
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                          onTap: () => context.push(Routes.search),
                          child: SizedBox(
                            height: 56,
                            child: Row(
                              children: [
                                const SizedBox(width: AppSpacing.lg),
                                Icon(
                                  Icons.search_rounded,
                                  color: colors.textPrimary,
                                ),
                                const SizedBox(width: AppSpacing.md),
                                Expanded(
                                  child: Text(
                                    l.search,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: context.text.bodyLarge?.copyWith(
                                      color: colors.textSecondary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  JzCircleButton(
                    icon: Icons.tune_rounded,
                    size: 56,
                    semanticLabel: l.filterTitle,
                    onTap: () => context.push(Routes.filter),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The other front door: the Telegram channel network, one tap from Home —
/// a lifted card with a volt glow in the corner and the plane in a disc.
class _TelegramBanner extends StatelessWidget {
  const _TelegramBanner();

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Material(
      color: colors.surface,
      borderRadius: BorderRadius.circular(AppRadius.xl),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.push(Routes.telegramChannels),
        child: Stack(
          children: [
            Positioned(
              right: -60,
              top: -60,
              width: 200,
              height: 200,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    colors: [
                      colors.accent.withValues(alpha: 0.22),
                      colors.accent.withValues(alpha: 0),
                    ],
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(AppSpacing.xl),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(l.homeTgTitle, style: context.text.headlineSmall),
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          l.homeTgBody,
                          style: context.text.bodyMedium?.copyWith(
                            color: colors.textSecondary,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.lg),
                  Container(
                    width: 64,
                    height: 64,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: colors.accent,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      Icons.send_rounded,
                      color: colors.onGold,
                      size: 26,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The map-first home centrepiece (mirrors the web homepage's "Map — the
/// centrepiece" section, right after the hero): a non-interactive preview —
/// wrapped in [IgnorePointer] so it can't steal the outer list's scroll
/// gesture — built from the jobs Home already loaded (no extra fetch), tap
/// anywhere to open the full interactive Explore tab. A seeker who wants the
/// plain list can just keep scrolling past it to the sections below.
class _HomeMapPreview extends ConsumerWidget {
  const _HomeMapPreview();

  static const _tashkent = LatLng(41.3111, 69.2797);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final jobs = ref.watch(recentJobsProvider).value ?? const <Job>[];
    final markers = [
      // Every job gets a pin — pinless postings fall back to their city
      // centroid so they still show on the preview map (matches Explore + web).
      for (final j in jobs)
        JzMapMarker(
          id: j.id,
          point: jobLatLng(lat: j.lat, lng: j.lng, city: j.city, id: j.id),
          label: j.salaryPillText ?? l.mapSalaryNegotiable,
        ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // No header action: the map card below already carries an "open
        // map" button, and the duplicate link squeezed the title to "…".
        SectionHeader(title: l.mapPreviewTitle),
        const SizedBox(height: AppSpacing.xs),
        Text(
          l.mapPreviewSubtitle,
          style: context.text.bodySmall?.copyWith(color: colors.textSecondary),
        ),
        const SizedBox(height: AppSpacing.md),
        Container(
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(AppRadius.xl),
          ),
          child: GestureDetector(
            onTap: () => context.go(Routes.explore),
            child: SizedBox(
              height: 220,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  IgnorePointer(
                    child: JzMapView(
                      initialCenter: markers.isNotEmpty
                          ? markers.first.point
                          : _tashkent,
                      initialZoom: 11,
                      markers: markers,
                      cluster: true,
                    ),
                  ),
                  // A transparent scrim keeps the "tap to open" affordance
                  // discoverable without hiding the pins underneath.
                  Positioned(
                    right: AppSpacing.md,
                    bottom: AppSpacing.md,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.md,
                        vertical: AppSpacing.sm,
                      ),
                      decoration: BoxDecoration(
                        color: colors.accent,
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.3),
                            blurRadius: 12,
                          ),
                        ],
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.near_me_rounded,
                            size: 16,
                            color: colors.onGold,
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          Text(
                            l.openFullMap,
                            style: context.text.labelLarge?.copyWith(
                              color: colors.onGold,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Recent jobs with a horizontal category filter row.
class _RecentSection extends StatefulWidget {
  const _RecentSection({required this.jobs});
  final List<Job> jobs;

  @override
  State<_RecentSection> createState() => _RecentSectionState();
}

class _RecentSectionState extends State<_RecentSection> {
  String _selected = '';

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final categories = <String>{
      for (final j in widget.jobs)
        if (j.categoryName != null && j.categoryName!.isNotEmpty)
          j.categoryName!,
    }.toList();
    final filtered = _selected.isEmpty
        ? widget.jobs
        : widget.jobs.where((j) => j.categoryName == _selected).toList();

    return Column(
      children: [
        SizedBox(
          height: 40,
          child: ListView(
            scrollDirection: Axis.horizontal,
            children: [
              _CategoryChip(
                label: l.categoryAll,
                selected: _selected.isEmpty,
                onTap: () => setState(() => _selected = ''),
              ),
              for (final c in categories)
                _CategoryChip(
                  label: localizedCategory(l, name: c),
                  selected: _selected == c,
                  onTap: () => setState(() => _selected = c),
                ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        for (final j in filtered)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: JobCard(job: j),
          ),
      ],
    );
  }
}

/// Personalized "Recommended for you" strip — open jobs matched to the seeker's
/// résumé by the shared `recommended_jobs` RPC (identical ranking to web).
/// Hidden until it has matches, so a seeker with no résumé just sees the normal
/// feed.
class _RecommendedForYou extends ConsumerWidget {
  const _RecommendedForYou();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final jobs = ref.watch(recommendedJobsProvider).value ?? const <Job>[];
    if (jobs.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionHeader(title: l.recommendedForYou),
        const SizedBox(height: AppSpacing.md),
        JobCardCarousel(jobs: jobs),
        const SizedBox(height: AppSpacing.xl),
      ],
    );
  }
}

/// "Browse by trade": tall photo cards, one per category with open
/// vacancies, its name and live count over the graded bottom of a real photo
/// of that work. Tapping opens the category's results. Hidden until the
/// counts load and when there are none.
class _BrowseByCategory extends ConsumerWidget {
  const _BrowseByCategory();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final cats = ref.watch(categoryCountsProvider).value ?? const [];
    if (cats.isEmpty) return const SizedBox.shrink();
    final top = cats.take(10).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: SectionHeader(title: l.browseByCategory),
        ),
        const SizedBox(height: AppSpacing.md),
        SizedBox(
          height: 200,
          child: ListView.separated(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            scrollDirection: Axis.horizontal,
            itemCount: top.length,
            separatorBuilder: (_, _) => const SizedBox(width: AppSpacing.md),
            itemBuilder: (_, i) =>
                _CategoryPhotoCard(name: top[i].name, count: top[i].count),
          ),
        ),
        const SizedBox(height: AppSpacing.xl),
      ],
    );
  }
}

class _CategoryPhotoCard extends StatelessWidget {
  const _CategoryPhotoCard({required this.name, required this.count});
  final String name;
  final int count;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final photo = categoryPhoto(name);
    return SizedBox(
      width: 150,
      child: Material(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => context.push(Routes.categoryResults(name)),
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (photo != null) ...[
                Image.asset(
                  photo,
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => const SizedBox.shrink(),
                ),
                const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      stops: [0.3, 1],
                      colors: [Color(0x00000000), Color(0xE6000000)],
                    ),
                  ),
                ),
              ],
              Positioned(
                top: AppSpacing.sm,
                right: AppSpacing.sm,
                child: Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.35),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.arrow_outward_rounded,
                    size: 16,
                    color: Colors.white,
                  ),
                ),
              ),
              Positioned(
                left: AppSpacing.md,
                right: AppSpacing.md,
                bottom: AppSpacing.md,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      localizedCategory(context.l10n, name: name),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.text.titleMedium?.copyWith(
                        color: photo != null ? Colors.white : null,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      context.l10n.vacancyCount(count),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.text.bodySmall?.copyWith(
                        color: photo != null
                            ? Colors.white70
                            : colors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CategoryChip extends StatelessWidget {
  const _CategoryChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.only(right: AppSpacing.sm),
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? colors.primary : colors.surfaceVariant,
            borderRadius: BorderRadius.circular(AppRadius.pill),
          ),
          child: Text(
            label,
            style: context.text.labelLarge?.copyWith(
              color: selected ? colors.onPrimary : colors.textPrimary,
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ),
    );
  }
}

/// What a seeker sees while there is not one open vacancy yet: say so, and
/// point at the one thing worth doing now — a filled-in profile, which is
/// what employers search and what the first matches are made from.
class _LaunchCard extends StatelessWidget {
  const _LaunchCard();

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.xl),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.xl),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.auto_awesome_rounded, color: colors.accent, size: 28),
          const SizedBox(height: AppSpacing.md),
          Text(l.launchEmptyTitle, style: context.text.titleLarge),
          const SizedBox(height: AppSpacing.sm),
          Text(
            l.launchEmptyBody,
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          JzPrimaryButton(
            label: l.launchEmptyCta,
            onPressed: () => context.push(Routes.yourProfile),
          ),
        ],
      ),
    );
  }
}

class _EmptyBox extends StatelessWidget {
  const _EmptyBox({required this.message});
  final String message;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Text(
        message,
        style: context.text.bodyMedium?.copyWith(
          color: context.colors.textSecondary,
        ),
      ),
    );
  }
}

class _ErrorBox extends StatelessWidget {
  const _ErrorBox({required this.message, this.onRetry});
  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            message,
            textAlign: TextAlign.center,
            style: context.text.bodyMedium?.copyWith(
              color: context.colors.textSecondary,
            ),
          ),
          if (onRetry != null)
            TextButton(onPressed: onRetry, child: Text(context.l10n.retry)),
        ],
      ),
    );
  }
}

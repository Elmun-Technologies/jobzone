import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/utils/uz_geo.dart';
import '../../../shared/widgets/jz_map/jz_map.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../commute/application/home_point_controller.dart';
import '../../commute/domain/home_point.dart';
import '../../commute/presentation/commute_badge.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/presentation/widgets/job_card.dart';
import '../../permissions/data/permission_service.dart';
import '../application/search_controller.dart';
import 'map_job_card.dart';

/// Map-style Explore screen. Jobs are plotted from each job's lat/lng as
/// clustered salary markers; a search + filter bar and a Map/List toggle sit on
/// top, with a job carousel along the bottom of the map. The map is Yandex
/// (official SDK) on mobile and OpenStreetMap on web (via [JzMapView]).
class ExplorePage extends ConsumerStatefulWidget {
  const ExplorePage({super.key});

  @override
  ConsumerState<ExplorePage> createState() => _ExplorePageState();
}

class _ExplorePageState extends ConsumerState<ExplorePage> {
  final _map = JzMapController();

  // Default view: Tashkent. Replaced by the device location on "my location".
  static const _initialCenter = LatLng(41.3111, 69.2797);

  int _tab = 0; // 0 = map, 1 = list
  LatLng? _myLocation;

  /// The carousel under the map. A pin tap scrolls it to that job's card;
  /// swiping it brings the map to the card's pin — the two stay in step.
  final _pages = PageController(viewportFraction: 0.86);
  String? _selectedId;

  /// True while the carousel moves on our own account (a pin tap, new
  /// results), when the map must stay where the seeker put it.
  bool _programmatic = false;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  /// A pin was tapped: its card slides in under the map, highlighted.
  void _focusJob(List<Job> jobs, Job job) {
    final i = jobs.indexWhere((j) => j.id == job.id);
    if (i < 0) return;
    setState(() => _selectedId = job.id);
    if (!_pages.hasClients) return;
    _programmatic = true;
    _pages
        .animateToPage(
          i,
          duration: const Duration(milliseconds: 320),
          curve: Curves.easeOutCubic,
        )
        .whenComplete(() => _programmatic = false);
  }

  /// The carousel settled on [job]: centre the map on its pin.
  void _onCardShown(Job job) {
    if (_programmatic || _selectedId == job.id) return;
    setState(() => _selectedId = job.id);
    _map.moveTo(
      jobLatLng(lat: job.lat, lng: job.lng, city: job.city, id: job.id),
      zoom: 14,
    );
  }

  Future<void> _goToMyLocation() async {
    final messenger = ScaffoldMessenger.of(context);
    final pos = await ref.read(permissionServiceProvider).currentPosition();
    if (!mounted) return;
    if (pos == null) {
      showInfoSnack(context, context.l10n.locationUnavailable);
      return;
    }
    final here = LatLng(pos.latitude, pos.longitude);
    setState(() => _myLocation = here);
    _map.moveTo(here, zoom: 13);
    messenger.clearSnackBars();
  }

  /// Zoom that frames a radius around home on a phone screen.
  static double _zoomFor(int? km) => switch (km) {
    null => 12,
    <= 2 => 14,
    <= 5 => 13,
    <= 10 => 12,
    _ => 11,
  };

  void _setRadius(int? km) {
    final ctrl = ref.read(searchControllerProvider.notifier);
    ctrl.applyFilters(
      km == null
          ? ctrl.filters.copyWith(clearRadius: true)
          : ctrl.filters.copyWith(radiusKm: km),
    );
    final home = ref.read(homePointProvider);
    if (home != null) {
      _map.moveTo(LatLng(home.lat, home.lng), zoom: _zoomFor(km));
    }
  }

  @override
  Widget build(BuildContext context) {
    final results = ref.watch(searchControllerProvider);
    final jobs = results.value ?? const <Job>[];
    final l = context.l10n;
    final home = ref.watch(homePointProvider);
    // A newly set home brings the map to it — the seeker just told us where
    // the search starts.
    // New results start the carousel from their first card.
    ref.listen(searchControllerProvider, (prev, next) {
      final before = prev?.value?.map((j) => j.id).join(',');
      final after = next.value?.map((j) => j.id).join(',');
      if (before == after) return;
      _selectedId = null;
      if (_pages.hasClients && _pages.page != 0) {
        _programmatic = true;
        _pages.jumpToPage(0);
        _programmatic = false;
      }
    });
    ref.listen(homePointProvider, (prev, next) {
      if (next != null && prev != next) {
        _map.moveTo(LatLng(next.lat, next.lng), zoom: 13);
      }
    });

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                AppSpacing.sm,
                AppSpacing.lg,
                AppSpacing.sm,
              ),
              child: Column(
                children: [
                  const _SearchBar(),
                  const SizedBox(height: AppSpacing.sm),
                  _RadiusRow(
                    radiusKm: ref
                        .read(searchControllerProvider.notifier)
                        .filters
                        .radiusKm,
                    onChanged: _setRadius,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  _MapListToggle(
                    value: _tab,
                    onChanged: (v) => setState(() => _tab = v),
                  ),
                ],
              ),
            ),
            Expanded(
              child: IndexedStack(
                index: _tab,
                children: [
                  _MapTab(
                    map: _map,
                    initialCenter: _initialCenter,
                    myLocation: _myLocation,
                    markers: [
                      if (home != null)
                        JzMapMarker(
                          id: 'home',
                          point: LatLng(home.lat, home.lng),
                          kind: JzMarkerKind.picked,
                          label: l.homePointChipSet,
                        ),
                      // Every job gets a pin: exact coords when set, else the
                      // city centroid (jittered) so a pinless posting is never
                      // dropped from the map — matches the web.
                      for (final job in jobs)
                        JzMapMarker(
                          id: job.id,
                          point: jobLatLng(
                            lat: job.lat,
                            lng: job.lng,
                            city: job.city,
                            id: job.id,
                          ),
                          // The pin IS the salary (Joyme-style price pill);
                          // the full title and details live in the preview
                          // sheet that opens on tap. Falls back to a
                          // "negotiable" label when no salary is stated.
                          label: job.salaryPillText ?? l.mapSalaryNegotiable,
                          imageUrl: job.companyLogoUrl,
                          tier: job.tierStandout
                              ? JzMarkerTier.premium
                              : job.tierGlowLogo
                              ? JzMarkerTier.brand
                              : JzMarkerTier.none,
                          onTap: () => _focusJob(jobs, job),
                        ),
                    ],
                    carousel: jobs,
                    pages: _pages,
                    selectedId: _selectedId,
                    onCardShown: _onCardShown,
                    onMyLocation: _goToMyLocation,
                    status: results,
                    onRetry: () =>
                        ref.read(searchControllerProvider.notifier).retry(),
                  ),
                  _ListTab(
                    tabs: const JobTypeTabs(),
                    results: results,
                    onRefresh: () =>
                        ref.read(searchControllerProvider.notifier).retry(),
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

class _MapTab extends StatelessWidget {
  const _MapTab({
    required this.map,
    required this.initialCenter,
    required this.myLocation,
    required this.markers,
    required this.carousel,
    required this.pages,
    required this.selectedId,
    required this.onCardShown,
    required this.onMyLocation,
    required this.status,
    required this.onRetry,
  });

  final JzMapController map;
  final LatLng initialCenter;
  final LatLng? myLocation;
  final List<JzMapMarker> markers;
  final List<Job> carousel;
  final PageController pages;
  final String? selectedId;
  final ValueChanged<Job> onCardShown;
  final VoidCallback onMyLocation;

  /// The search async state, so the map surfaces data loading/errors instead of
  /// silently showing a bare Tashkent map with no pins and no explanation.
  final AsyncValue<List<Job>> status;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Positioned.fill(
          child: JzMapView(
            controller: map,
            initialCenter: initialCenter,
            initialZoom: 11,
            cluster: true,
            myLocation: myLocation,
            markers: markers,
          ),
        ),
        // Data-loading chip (map tiles have their own placeholder; this covers
        // the job fetch): only while loading and nothing is plotted yet.
        // The work-type tabs float over the top of the map.
        const Positioned(
          top: AppSpacing.sm,
          left: 0,
          right: 0,
          child: JobTypeTabs(floating: true),
        ),
        if (status.isLoading && markers.isEmpty)
          const Positioned(
            top: AppSpacing.xxl + AppSpacing.lg,
            left: 0,
            right: 0,
            child: Center(child: _MapStatusChip.loading()),
          ),
        if (status.hasError)
          Positioned(
            top: AppSpacing.xxl + AppSpacing.lg,
            left: AppSpacing.lg,
            right: AppSpacing.lg,
            child: _MapStatusChip.error(onRetry: onRetry),
          ),
        Positioned(
          right: AppSpacing.lg,
          // Just above the carousel, which grows with the text size.
          bottom: mapJobCardHeight(context) + AppSpacing.lg + AppSpacing.sm,
          child: _NearMeButton(onTap: onMyLocation),
        ),
        Positioned(
          left: 0,
          right: 0,
          bottom: AppSpacing.lg,
          child: SizedBox(
            // Compact cards — who, how much, how far — so the map stays the
            // screen on a small phone; the full card is one tap away.
            height: mapJobCardHeight(context),
            child: carousel.isEmpty
                ? const SizedBox.shrink()
                : JzFadeSlideIn(
                    dy: 16,
                    duration: const Duration(milliseconds: 320),
                    child: PageView.builder(
                      controller: pages,
                      padEnds: false,
                      itemCount: carousel.length,
                      onPageChanged: (i) => onCardShown(carousel[i]),
                      // Every card settles on the same left margin, with
                      // the next one peeking in on the right.
                      itemBuilder: (_, i) => Padding(
                        padding: const EdgeInsets.only(left: AppSpacing.lg),
                        child: MapJobCard(
                          job: carousel[i],
                          selected: carousel[i].id == selectedId,
                        ),
                      ),
                    ),
                  ),
          ),
        ),
      ],
    );
  }
}

class _ListTab extends StatelessWidget {
  const _ListTab({
    required this.tabs,
    required this.results,
    required this.onRefresh,
  });

  final Widget tabs;

  final AsyncValue<List<Job>> results;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final body = results.when(
      loading: () => const JobListSkeleton(),
      error: (_, _) => JzErrorState(
        title: l.errorTitle,
        message: l.errUnknown,
        retryLabel: l.retry,
        onRetry: () {
          onRefresh();
        },
      ),
      data: (jobs) => jobs.isEmpty
          ? JzEmptyState(icon: Icons.work_outline_rounded, title: l.noJobsTitle)
          : RefreshIndicator(
              onRefresh: onRefresh,
              child: ListView.separated(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.lg,
                ),
                itemCount: jobs.length,
                separatorBuilder: (_, _) =>
                    const SizedBox(height: AppSpacing.md),
                itemBuilder: (_, i) => JobCard(job: jobs[i]),
              ),
            ),
    );
    return Column(
      children: [
        tabs,
        const SizedBox(height: AppSpacing.sm),
        Expanded(child: body),
      ],
    );
  }
}

class _SearchBar extends ConsumerWidget {
  const _SearchBar();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    ref.watch(searchControllerProvider);
    final active = ref
        .read(searchControllerProvider.notifier)
        .filters
        .activeCount;
    return Row(
      children: [
        Expanded(
          child: Semantics(
            button: true,
            label: l.search,
            child: GestureDetector(
              onTap: () => context.push(Routes.search),
              child: Container(
                height: 52,
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                decoration: BoxDecoration(
                  color: colors.surface,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.08),
                      blurRadius: 12,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: Row(
                  children: [
                    Icon(Icons.search_rounded, color: colors.textSecondary),
                    const SizedBox(width: AppSpacing.sm),
                    Text(
                      l.search,
                      style: context.text.bodyMedium?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        const SizedBox(width: AppSpacing.md),
        Semantics(
          button: true,
          label: l.filterTitle,
          child: GestureDetector(
            onTap: () => context.push(Routes.filter),
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  height: 52,
                  width: 52,
                  decoration: BoxDecoration(
                    color: colors.gold,
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  child: Icon(Icons.tune_rounded, color: colors.onGold),
                ),
                if (active > 0)
                  Positioned(
                    right: -2,
                    top: -2,
                    child: Container(
                      constraints: const BoxConstraints(minWidth: 18),
                      padding: const EdgeInsets.symmetric(horizontal: 5),
                      height: 18,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: colors.danger,
                        borderRadius: BorderRadius.circular(9),
                      ),
                      child: Text(
                        '$active',
                        style: context.text.labelSmall?.copyWith(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                          height: 1,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _MapListToggle extends StatelessWidget {
  const _MapListToggle({required this.value, required this.onChanged});
  final int value;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: context.colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.md),
      ),
      child: Row(
        children: [
          Expanded(child: _seg(context, l.tabMap, 0)),
          Expanded(child: _seg(context, l.tabList, 1)),
        ],
      ),
    );
  }

  Widget _seg(BuildContext context, String label, int index) {
    final colors = context.colors;
    final selected = value == index;
    return GestureDetector(
      onTap: () => onChanged(index),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.symmetric(vertical: 10),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? colors.surface : Colors.transparent,
          borderRadius: BorderRadius.circular(AppRadius.sm),
        ),
        child: Text(
          label,
          style: context.text.labelLarge?.copyWith(
            color: selected ? colors.primary : colors.textSecondary,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
          ),
        ),
      ),
    );
  }
}

/// A small floating pill over the map: a spinner while jobs load, or an error
/// message with a retry action if the fetch failed.
class _MapStatusChip extends StatelessWidget {
  const _MapStatusChip.loading() : _error = false, onRetry = null;
  const _MapStatusChip.error({required this.onRetry}) : _error = true;

  final bool _error;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.pill),
        boxShadow: [
          BoxShadow(color: Colors.black.withValues(alpha: 0.1), blurRadius: 8),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: _error
            ? [
                Icon(
                  Icons.error_outline_rounded,
                  size: 18,
                  color: colors.danger,
                ),
                const SizedBox(width: AppSpacing.sm),
                Flexible(
                  child: Text(
                    l.errUnknown,
                    style: context.text.bodySmall,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                GestureDetector(
                  onTap: onRetry,
                  child: Text(
                    l.retry,
                    style: context.text.labelMedium?.copyWith(
                      color: colors.primary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ]
            : const [
                SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ],
      ),
    );
  }
}

/// A labelled "Near me" pill that recentres the map on the user's location
/// (matches the reference apps' "Yaqinimda" button).
class _NearMeButton extends StatelessWidget {
  const _NearMeButton({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Material(
      color: colors.surface,
      shape: const StadiumBorder(),
      elevation: 2,
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.md,
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.near_me_rounded, size: 18, color: colors.primary),
              const SizedBox(width: AppSpacing.xs),
              Text(
                context.l10n.nearMe,
                style: context.text.labelLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Joymee-style chip row under the search bar: the home chip, then "within
/// N km" chips once a home exists. One tap re-runs the search and frames the
/// radius on the map.
class _RadiusRow extends ConsumerWidget {
  const _RadiusRow({required this.radiusKm, required this.onChanged});

  final int? radiusKm;
  final ValueChanged<int?> onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    ref.watch(searchControllerProvider);
    final hasHome = ref.watch(homePointProvider) != null;
    return SizedBox(
      height: 40,
      child: ListView(
        scrollDirection: Axis.horizontal,
        children: [
          const HomePointChip(),
          if (hasHome)
            for (final km in kCommuteRadiiKm)
              Padding(
                padding: const EdgeInsets.only(left: AppSpacing.sm),
                child: ChoiceChip(
                  label: Text(l.radiusWithin('$km')),
                  selected: radiusKm == km,
                  showCheckmark: false,
                  selectedColor: colors.primary,
                  labelStyle: context.text.labelLarge?.copyWith(
                    color: radiusKm == km
                        ? colors.onPrimary
                        : colors.textPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                  shape: StadiumBorder(
                    side: BorderSide(
                      color: radiusKm == km ? colors.primary : colors.border,
                    ),
                  ),
                  onSelected: (on) => onChanged(on ? km : null),
                ),
              ),
        ],
      ),
    );
  }
}

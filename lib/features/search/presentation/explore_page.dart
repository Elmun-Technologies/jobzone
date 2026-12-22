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
import '../../commute/presentation/home_point_sheet.dart';
import '../../geo/application/local_area_controller.dart';
import '../../geo/presentation/local_area_picker.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/presentation/util/job_labels.dart';
import '../../jobs/presentation/util/job_map.dart';
import '../../jobs/presentation/widgets/job_card.dart';
import '../../permissions/data/permission_service.dart';
import '../application/search_controller.dart';
import '../domain/search_filters.dart';
import 'map_job_card.dart';
import 'widgets/job_pay_tabs.dart';
import 'widgets/search_empty.dart';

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
  SearchFilters? _boxOrigin, _bounded;

  // Default view: Tashkent. Replaced by the device location on "my location".
  static const _initialCenter = LatLng(41.3111, 69.2797);

  int _tab = 0; // 0 = map, 1 = list
  LatLng? _myLocation;

  /// The carousel under the map. A pin tap scrolls it to that job's card;
  /// swiping it brings the map to the card's pin — the two stay in step.
  final _pages = PageController(viewportFraction: 0.86);
  String? _selectedId;
  SearchFilters? _visibleMapFilters;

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
    if (jobMapPoint(job) case final point?) _map.moveTo(point, zoom: 14);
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
    final listResults = ref.watch(searchControllerProvider);
    final filters = ref.read(searchControllerProvider.notifier).filters;
    // Avoid requesting thousands of map rows on every keystroke while the
    // search route covers Explore, or when the list tab is in front.
    final mapActive =
        _tab == 0 &&
        TickerMode.valuesOf(context).enabled &&
        (ModalRoute.isCurrentOf(context) ?? true);
    // Keep the loaded pages when a job detail covers the map. Release them
    // when filters change so an old fetch cannot update the new results.
    if (mapActive) _visibleMapFilters = filters;
    final scoped = identical(_boxOrigin, filters) ? _bounded : null;
    final mapSource = mapJobsProvider(scoped ?? filters);
    final results = _visibleMapFilters == filters
        ? ref.watch(mapSource)
        : const AsyncLoading<MapJobs>();
    final area = ref.watch(localAreaProvider);
    final jobs = results.isLoading || results.hasError
        ? const <Job>[]
        : results.requireValue.jobs
              .where((j) => jobMapPoint(j) != null)
              .toList();
    final home = ref.watch(homePointProvider);
    final homeCenter = home == null ? null : LatLng(home.lat, home.lng);
    final commuting =
        filters.radiusKm != null || filters.sort == SearchSort.nearest;
    final center =
        (commuting ? homeCenter : null) ??
        cityLatLng(filters.city) ??
        areaMapCenter(area) ??
        homeCenter ??
        _initialCenter;
    if (_visibleMapFilters == filters) {
      ref.listen(mapSource, (prev, next) {
        final before = prev?.asData?.value.jobs;
        final after = next.asData?.value.jobs;
        if (after == null || identical(before, after)) return;
        // A nearest-first append can insert pins before the current card.
        // Keep that job under the reader's finger without moving the map.
        final selected = _selectedId ?? before?.firstOrNull?.id;
        final target = after.indexWhere((j) => j.id == selected);
        if (target < 0) _selectedId = null;
        if (!_pages.hasClients) return;
        final index = target < 0 ? 0 : target;
        if (_pages.page?.round() == index) return;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted ||
              !_pages.hasClients ||
              ref.read(searchControllerProvider.notifier).filters != filters) {
            return;
          }
          _programmatic = true;
          _pages.jumpToPage(index);
          _programmatic = false;
        });
      });
    }
    ref.listen(homePointProvider, (prev, next) {
      if (next != null && prev != next) {
        _map.moveTo(LatLng(next.lat, next.lng), zoom: 13);
      }
    });

    final header = _ExploreHeader(
      showingList: _tab == 1,
      onToggleList: () => setState(() => _tab = _tab == 0 ? 1 : 0),
      onRadius: _setRadius,
    );

    // The map is the whole screen; the search, filters and tabs float over
    // it. The list view keeps the same header on a plain background.
    return Scaffold(
      body: IndexedStack(
        index: _tab,
        children: [
          _MapTab(
            map: _map,
            header: header,
            // Set the starting viewport only. Keep the map free to pan.
            initialCenter: center,
            initialZoom: commuting && home != null
                ? _zoomFor(filters.radiusKm)
                : 11,
            myLocation: _myLocation,
            markers: [
              if (home != null)
                JzMapMarker(
                  id: 'home',
                  point: LatLng(home.lat, home.lng),
                  kind: JzMarkerKind.home,
                ),
              for (final job in jobs)
                JzMapMarker(
                  id: job.id,
                  point: jobMapPoint(job)!,
                  // The pin IS the salary (Joyme-style price pill);
                  // the full title and details live in the preview
                  // sheet that opens on tap. Falls back to a
                  // "negotiable" label when no salary is stated.
                  label: jobSalaryLabel(context, job, pin: true),
                  tier: job.tierStandout
                      ? JzMarkerTier.premium
                      : job.tierGlowLogo
                      ? JzMarkerTier.brand
                      : JzMarkerTier.none,
                  selected: job.id == _selectedId,
                  weight: job.salaryMax ?? job.salaryMin ?? 0,
                  onTap: () => _focusJob(jobs, job),
                ),
            ],
            carousel: jobs,
            pages: _pages,
            selectedId: _selectedId,
            onCardShown: _onCardShown,
            onMyLocation: _goToMyLocation,
            status: results,
            onRetry: () => ref.invalidate(mapSource),
            onMore: () => ref.read(mapSource.notifier).loadMore(),
            onHere: () {
              final b = _map.readBounds?.call();
              if (b == null) return;
              setState(() {
                _boxOrigin = filters;
                _bounded = filters.copyWith(mapBounds: b);
                _selectedId = null;
              });
            },
            onCountry: scoped == null
                ? null
                : () => setState(() {
                    _boxOrigin = null;
                    _bounded = null;
                    _selectedId = null;
                  }),
          ),
          SafeArea(
            bottom: false,
            child: Column(
              children: [
                header,
                if (filters.useLocalOrder)
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                    child: LocalAreaPicker(),
                  ),
                const SizedBox(height: AppSpacing.sm),
                Expanded(
                  child: _ListTab(
                    daily: filters.isDaily,
                    results: listResults,
                    onRefresh: () =>
                        ref.read(searchControllerProvider.notifier).retry(),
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

class _MapTab extends StatelessWidget {
  const _MapTab({
    required this.map,
    required this.header,
    required this.initialCenter,
    required this.initialZoom,
    required this.myLocation,
    required this.markers,
    required this.carousel,
    required this.pages,
    required this.selectedId,
    required this.onCardShown,
    required this.onMyLocation,
    required this.status,
    required this.onRetry,
    required this.onMore,
    required this.onHere,
    required this.onCountry,
  });

  final JzMapController map;

  /// Search, filters and tabs, floating over the top of the map.
  final Widget header;
  final LatLng initialCenter;
  final double initialZoom;
  final LatLng? myLocation;
  final List<JzMapMarker> markers;
  final List<Job> carousel;
  final PageController pages;
  final String? selectedId;
  final ValueChanged<Job> onCardShown;
  final VoidCallback onMyLocation;

  /// The search async state, so the map surfaces data loading/errors instead of
  /// silently showing a bare Tashkent map with no pins and no explanation.
  final AsyncValue<MapJobs> status;
  final VoidCallback onRetry;
  final VoidCallback onMore, onHere;
  final VoidCallback? onCountry;

  @override
  Widget build(BuildContext context) {
    final page = status.asData?.value;
    final hasMore = page?.nextOffset != null;
    return Stack(
      children: [
        Positioned.fill(
          child: JzMapView(
            controller: map,
            initialCenter: initialCenter,
            initialZoom: initialZoom,
            cluster: true,
            myLocation: myLocation,
            markers: markers,
          ),
        ),
        // The header, then (while the jobs load or if they fail) a status
        // chip under it. Map tiles have their own placeholder.
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          child: SafeArea(
            bottom: false,
            child: Column(
              children: [
                header,
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 4,
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Flexible(
                        child: FilledButton.tonalIcon(
                          onPressed: onHere,
                          icon: const Icon(Icons.location_searching, size: 18),
                          label: Text(
                            context.l10n.mapSearchArea,
                            textAlign: TextAlign.center,
                          ),
                        ),
                      ),
                      if (onCountry != null)
                        IconButton.filledTonal(
                          tooltip: context.l10n.mapSearchAll,
                          onPressed: onCountry,
                          icon: const Icon(Icons.public),
                        ),
                    ],
                  ),
                ),
                if (status.isLoading && carousel.isEmpty)
                  const Padding(
                    padding: EdgeInsets.only(top: AppSpacing.md),
                    child: _MapStatusChip.loading(),
                  ),
                if (hasMore)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.lg,
                      AppSpacing.sm,
                      AppSpacing.lg,
                      0,
                    ),
                    child: page!.loadingMore
                        ? const _MapStatusChip.loading()
                        : FilledButton.icon(
                            onPressed: onMore,
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(0, 48),
                            ),
                            icon: Icon(
                              page.failed
                                  ? Icons.refresh_rounded
                                  : Icons.add_location_alt_outlined,
                              size: 18,
                            ),
                            label: Text(
                              page.failed
                                  ? context.l10n.mapRetryMore
                                  : context.l10n.mapLoadMore,
                              textAlign: TextAlign.center,
                            ),
                          ),
                  ),
                if (!status.isLoading && status.hasError)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.lg,
                      AppSpacing.md,
                      AppSpacing.lg,
                      0,
                    ),
                    child: _MapStatusChip.error(onRetry: onRetry),
                  ),
              ],
            ),
          ),
        ),
        if (!status.isLoading &&
            !status.hasError &&
            !hasMore &&
            carousel.isEmpty)
          Positioned(
            left: AppSpacing.lg,
            right: AppSpacing.lg,
            bottom: AppSpacing.lg,
            child: Card(
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxHeight: MediaQuery.sizeOf(context).height * .45,
                ),
                child: const SingleChildScrollView(child: SearchEmpty()),
              ),
            ),
          ),
        // How many vacancies the map holds right now — a live count with a
        // pulsing volt dot, so the map reads as alive before a pin is tapped.
        if (carousel.isNotEmpty)
          Positioned(
            left: AppSpacing.lg,
            right: 72,
            bottom: mapJobCardHeight(context) + AppSpacing.lg + AppSpacing.md,
            child: Align(
              alignment: Alignment.centerLeft,
              child: _CountPill(count: carousel.length),
            ),
          ),
        Positioned(
          right: AppSpacing.lg,
          // Just above the carousel, which grows with the text size.
          bottom: mapJobCardHeight(context) + AppSpacing.lg + AppSpacing.md,
          child: _RoundMapButton(
            icon: Icons.near_me_rounded,
            label: context.l10n.nearMe,
            onTap: onMyLocation,
          ),
        ),
        if (carousel.isNotEmpty)
          Positioned(
            left: 0,
            right: 0,
            bottom: AppSpacing.lg,
            child: SizedBox(
              // Compact cards — who, how much, how far — so the map stays the
              // screen on a small phone; the full card is one tap away.
              height: mapJobCardHeight(context),
              child: JzFadeSlideIn(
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
    required this.results,
    required this.onRefresh,
    required this.daily,
  });

  final bool daily;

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
          ? RefreshIndicator(
              onRefresh: onRefresh,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: const [SearchEmpty()],
              ),
            )
          : RefreshIndicator(
              onRefresh: onRefresh,
              child: ListView.separated(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.lg,
                ),
                itemCount: jobs.length + (daily ? 1 : 0),
                separatorBuilder: (_, _) =>
                    const SizedBox(height: AppSpacing.md),
                itemBuilder: (_, i) {
                  if (daily && i == 0) {
                    return Text(
                      l.jobsDailyNote,
                      style: context.text.bodySmall?.copyWith(
                        color: context.colors.textSecondary,
                      ),
                    );
                  }
                  final job = jobs[daily ? i - 1 : i];
                  return JobCard(key: ValueKey(job.id), job: job);
                },
              ),
            ),
    );
    return body;
  }
}

/// The floating header of Explore: a search field, the filters and a
/// map ↔ list switch on one line; the home/radius chip and the work-type
/// tabs on the next. Everything else lives behind the filters button.
class _ExploreHeader extends ConsumerWidget {
  const _ExploreHeader({
    required this.showingList,
    required this.onToggleList,
    required this.onRadius,
  });

  final bool showingList;
  final VoidCallback onToggleList;
  final ValueChanged<int?> onRadius;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    ref.watch(searchControllerProvider);
    final filters = ref.read(searchControllerProvider.notifier).filters;
    final active = filters.activeCount;
    return Padding(
      padding: const EdgeInsets.only(top: AppSpacing.sm),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: Row(
              children: [
                Expanded(
                  child: Semantics(
                    button: true,
                    label: l.search,
                    child: _Floating(
                      radius: AppRadius.pill,
                      onTap: () => context.push(Routes.search),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.lg,
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.search_rounded,
                              size: 22,
                              color: colors.textSecondary,
                            ),
                            const SizedBox(width: AppSpacing.sm),
                            Expanded(
                              child: Text(
                                filters.query.isEmpty
                                    ? l.searchFieldHint
                                    : filters.query,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: context.text.bodyMedium?.copyWith(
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
                const SizedBox(width: AppSpacing.sm),
                _RoundMapButton(
                  icon: Icons.tune_rounded,
                  label: l.filterTitle,
                  badge: active,
                  onTap: () => context.push(Routes.filter),
                ),
                const SizedBox(width: AppSpacing.sm),
                _RoundMapButton(
                  icon: showingList
                      ? Icons.map_outlined
                      : Icons.format_list_bulleted_rounded,
                  label: showingList ? l.tabMap : l.tabList,
                  onTap: onToggleList,
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              const SizedBox(width: AppSpacing.lg),
              _HomeRadiusChip(radiusKm: filters.radiusKm, onRadius: onRadius),
              const SizedBox(width: AppSpacing.sm),
              const Expanded(child: _TabsTail()),
            ],
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.sm,
              AppSpacing.lg,
              0,
            ),
            child: JobPayTabs(
              daily: filters.isDaily,
              floating: !showingList,
              onChanged: (daily) => ref
                  .read(searchControllerProvider.notifier)
                  .applyFilters(filters.withDailyPay(daily)),
            ),
          ),
        ],
      ),
    );
  }
}

/// The work-type bar, inset on the right so it lines up with the search.
class _TabsTail extends StatelessWidget {
  const _TabsTail();

  @override
  Widget build(BuildContext context) => const Padding(
    padding: EdgeInsets.only(right: AppSpacing.lg),
    child: JobTypeTabs(floating: true),
  );
}

/// A white surface floating over the map: soft shadow, no outline.
class _Floating extends StatelessWidget {
  const _Floating({
    required this.child,
    required this.onTap,
    this.radius = AppRadius.pill,
    this.square = false,
  });

  final Widget child;
  final VoidCallback onTap;
  final double radius;

  /// As wide as it is tall (a round icon button).
  final bool square;

  /// Height of every floating control: the theme's tap target, scaled with
  /// the text so a ×1.3 label never clips.
  static double heightOf(BuildContext context) =>
      MediaQuery.textScalerOf(context).scale(48).clamp(48, 60);

  @override
  Widget build(BuildContext context) {
    final h = heightOf(context);
    return Container(
      height: h,
      width: square ? h : null,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.10),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Material(
        color: context.colors.surface,
        borderRadius: BorderRadius.circular(radius),
        clipBehavior: Clip.antiAlias,
        child: InkWell(onTap: onTap, child: child),
      ),
    );
  }
}

/// A round white map button (filters, list, near me) with an optional ink
/// count badge.
class _RoundMapButton extends StatelessWidget {
  const _RoundMapButton({
    required this.icon,
    required this.label,
    required this.onTap,
    this.badge = 0,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final int badge;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Semantics(
      button: true,
      label: label,
      child: Tooltip(
        message: label,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            _Floating(
              square: true,
              onTap: onTap,
              child: Center(
                child: Icon(icon, size: 22, color: colors.textPrimary),
              ),
            ),
            if (badge > 0)
              Positioned(
                right: -2,
                top: -2,
                child: Container(
                  constraints: const BoxConstraints(minWidth: 18),
                  padding: const EdgeInsets.symmetric(horizontal: 5),
                  height: 18,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: colors.textPrimary,
                    borderRadius: BorderRadius.circular(9),
                    border: Border.all(color: colors.surface, width: 1.5),
                  ),
                  child: Text(
                    '$badge',
                    style: context.text.labelSmall?.copyWith(
                      color: colors.surface,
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

/// Home + distance in one chip: "Uyni belgilang" until a home is set, then
/// "⌂ 5 km gacha" (or "⌂ Uyim"), which opens the distance choices.
class _HomeRadiusChip extends ConsumerWidget {
  const _HomeRadiusChip({required this.radiusKm, required this.onRadius});

  final int? radiusKm;
  final ValueChanged<int?> onRadius;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final hasHome = ref.watch(homePointProvider) != null;
    final label = !hasHome
        ? l.homePointChipUnset
        : radiusKm == null
        ? l.homePointChipSet
        : l.radiusWithin('$radiusKm');
    final on = hasHome && radiusKm != null;
    return Container(
      height: MediaQuery.textScalerOf(context).scale(36) + 12,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.pill),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.10),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Material(
        color: on ? colors.textPrimary : colors.surface,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => hasHome
              ? _showRadiusSheet(context, radiusKm, onRadius)
              : showHomePointSheet(context),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  hasHome ? Icons.home_rounded : Icons.add_home_outlined,
                  size: 18,
                  color: on ? colors.surface : colors.textPrimary,
                ),
                const SizedBox(width: AppSpacing.xs),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 120),
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.text.labelLarge?.copyWith(
                      color: on ? colors.surface : colors.textPrimary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (hasHome) ...[
                  const SizedBox(width: 2),
                  Icon(
                    Icons.expand_more_rounded,
                    size: 18,
                    color: on ? colors.surface : colors.textSecondary,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Distance from home: any, or within 2 / 5 / 10 / 20 km; and a way to move
/// the home point itself.
Future<void> _showRadiusSheet(
  BuildContext context,
  int? current,
  ValueChanged<int?> onRadius,
) {
  return showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    // Sized to its content, so "move home" is never below the fold.
    isScrollControlled: true,
    builder: (sheet) {
      final l = sheet.l10n;
      final colors = sheet.colors;
      Widget option(int? km, String label) {
        final on = current == km;
        return ListTile(
          title: Text(
            label,
            style: sheet.text.bodyLarge?.copyWith(
              fontWeight: on ? FontWeight.w700 : FontWeight.w500,
            ),
          ),
          trailing: on
              ? Icon(Icons.check_rounded, color: colors.textPrimary)
              : null,
          onTap: () {
            Navigator.of(sheet).pop();
            onRadius(km);
          },
        );
      }

      return SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.sm,
                ),
                child: Text(l.radiusTitle, style: sheet.text.titleMedium),
              ),
              option(null, l.radiusAny),
              for (final km in kCommuteRadiiKm)
                option(km, l.radiusWithin('$km')),
              const Divider(height: AppSpacing.lg),
              ListTile(
                leading: Icon(
                  Icons.edit_location_alt_outlined,
                  color: colors.textPrimary,
                ),
                title: Text(l.homePointTitle),
                onTap: () {
                  Navigator.of(sheet).pop();
                  showHomePointSheet(context);
                },
              ),
              const SizedBox(height: AppSpacing.sm),
            ],
          ),
        ),
      );
    },
  );
}

/// "12 ta vakansiya" on a floating capsule, with a pulsing volt dot.
class _CountPill extends StatelessWidget {
  const _CountPill({required this.count});
  final int count;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      height: 40,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.pill),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.18),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          JzPulse(child: _Dot(color: colors.accent)),
          const SizedBox(width: AppSpacing.sm),
          Flexible(
            child: Text(
              context.l10n.filterShowCount(count),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: context.text.labelLarge?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Dot extends StatelessWidget {
  const _Dot({required this.color});
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    width: 8,
    height: 8,
    decoration: BoxDecoration(color: color, shape: BoxShape.circle),
  );
}

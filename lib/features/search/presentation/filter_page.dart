import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/utils/money.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/enums/enums.dart';
import '../../../shared/options/option_lists.dart';
import '../../commute/application/home_point_controller.dart';
import '../../commute/domain/home_point.dart';
import '../../commute/presentation/commute_badge.dart';
import '../../geo/application/local_area_controller.dart';
import '../../jobs/presentation/util/job_labels.dart';
import '../../preferences/presentation/widgets/preference_step.dart';
import '../application/search_controller.dart';
import '../data/search_repository.dart';
import '../domain/search_filters.dart';
import 'widgets/job_pay_tabs.dart';

class FilterPage extends ConsumerStatefulWidget {
  const FilterPage({super.key});

  @override
  ConsumerState<FilterPage> createState() => _FilterPageState();
}

class _FilterPageState extends ConsumerState<FilterPage> {
  late SearchFilters _draft;

  /// Live count of vacancies matching [_draft], shown on the apply button.
  /// Null until the first (debounced) count resolves.
  int? _count;
  Timer? _countTimer;
  (SearchFilters, HomePoint?)? _pending;

  @override
  void initState() {
    super.initState();
    _draft = ref.read(searchControllerProvider.notifier).filters;
  }

  @override
  void dispose() {
    _countTimer?.cancel();
    super.dispose();
  }

  // Each draft is immutable. A slow count for a previous selection must
  // never overwrite the current button, or trigger another count on rebuild.
  void _scheduleCount(HomePoint? home) {
    final request = (_draft, _draft.radiusKm != null ? home : null);
    if (_pending == request) return;
    _pending = request;
    _count = null;
    _countTimer?.cancel();
    _countTimer = Timer(const Duration(milliseconds: 250), () async {
      try {
        final n = await ref.read(searchRepositoryProvider).count(request.$1);
        if (mounted && _pending == request) setState(() => _count = n);
      } catch (_) {
        // The preview is optional. Keep the generic Apply label and let the
        // main search handle retries instead of failing the filter sheet.
      }
    });
  }

  Set<String> _toggled(Set<String> set, String value) {
    final next = {...set};
    next.contains(value) ? next.remove(value) : next.add(value);
    return next;
  }

  @override
  Widget build(BuildContext context) {
    _scheduleCount(ref.watch(homePointProvider));
    final showLocal =
        _draft.canPrioritizeArea && ref.watch(localAreaProvider) != null;
    final l = context.l10n;
    final colors = context.colors;
    // Daily rates need steps smaller than the regular slider's 5m UZS.
    final daily = _draft.isDaily;
    final salaryMax = daily ? 1000000.0 : 30000000.0;
    String tick(num value) {
      final amount = daily
          ? groupDigits(value)
          : '${(value / 1000000).round()} ${mlnLabel()}';
      return value >= salaryMax ? '$amount+' : amount;
    }

    final salary = RangeValues(
      (_draft.salaryMin ?? 0).toDouble().clamp(0, salaryMax),
      (_draft.salaryMax ?? salaryMax).toDouble().clamp(0, salaryMax),
    );
    final cities = cityOptions(l);
    final selectedCity = _draft.city != null && cities.containsKey(_draft.city)
        ? _draft.city!
        : '';

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.filterTitle),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.lg,
                ),
                children: [
                  // Distance from home leads the sheet: it is the question
                  // this product exists to answer.
                  _RadiusSection(
                    radiusKm: _draft.radiusKm,
                    onChanged: (km) => setState(
                      () => _draft = km == null
                          ? _draft.copyWith(clearRadius: true)
                          : _draft.copyWith(radiusKm: km),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  Text(l.locationLabel, style: _sectionStyle(context)),
                  const SizedBox(height: AppSpacing.sm),
                  DropdownButtonFormField<String>(
                    key: ValueKey(selectedCity),
                    initialValue: selectedCity,
                    isExpanded: true,
                    hint: Text(l.anyCity),
                    items: [
                      DropdownMenuItem(value: '', child: Text(l.anyCity)),
                      for (final c in cities.entries)
                        DropdownMenuItem(value: c.key, child: Text(c.value)),
                    ],
                    onChanged: (v) => setState(
                      () => _draft = v == null || v.isEmpty
                          ? _draft.copyWith(clearCity: true)
                          : _draft.copyWith(city: v),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  JobPayTabs(
                    daily: daily,
                    onChanged: (value) =>
                        setState(() => _draft = _draft.withDailyPay(value)),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  if (daily) ...[
                    Text(l.jobsDailyNote, style: context.text.bodySmall),
                    const SizedBox(height: AppSpacing.md),
                  ],
                  Text(
                    daily
                        ? '${l.salaryLabel} · ${uzsLabel()}${l.perDay}'
                        : l.salaryLabel,
                    style: _sectionStyle(context),
                  ),
                  RangeSlider(
                    key: ValueKey(daily),
                    values: salary,
                    max: salaryMax,
                    divisions: daily ? 20 : 6,
                    labels: RangeLabels(tick(salary.start), tick(salary.end)),
                    onChanged: (v) => setState(
                      () => _draft = _draft
                          .copyWith(clearSalary: true)
                          .copyWith(
                            salaryMin: v.start == 0 ? null : v.start.round(),
                            salaryMax: v.end >= salaryMax
                                ? null
                                : v.end.round(),
                          ),
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      // Flexible: four tick labels at large text on a 320px
                      // phone are wider than the slider; each may shrink.
                      for (final k
                          in daily
                              ? const [0, 500000, 1000000]
                              : const [0, 10000000, 20000000, 30000000])
                        Flexible(
                          child: Text(
                            tick(k),
                            maxLines: 1,
                            softWrap: false,
                            overflow: TextOverflow.fade,
                            style: context.text.labelSmall?.copyWith(
                              color: colors.textSecondary,
                            ),
                          ),
                        ),
                    ],
                  ),
                  if (!daily) ...[
                    const SizedBox(height: AppSpacing.md),
                    _ChipSection(
                      title: l.salaryPeriodLabel,
                      options: {
                        'hour': l.periodHour,
                        'shift': l.payShift,
                        'task': l.payTask,
                        'week': l.periodWeek,
                        'month': l.periodMonth,
                        'year': l.periodYear,
                      },
                      selected: _draft.salaryPeriods,
                      onChanged: (s) => setState(
                        () => _draft = _draft.copyWith(salaryPeriods: s),
                      ),
                    ),
                  ],
                  const SizedBox(height: AppSpacing.xl),
                  _ChipSection(
                    title: l.fieldWorkingModel,
                    options: {
                      for (final e in WorkingModel.values)
                        e.wire: workingModelLabel(context, e.wire) ?? e.wire,
                    },
                    selected: _draft.workingModels,
                    onChanged: (s) => setState(
                      () => _draft = _draft.copyWith(workingModels: s),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  _ChipSection(
                    title: l.fieldJobType,
                    options: {
                      for (final e in JobType.values)
                        e.wire: jobTypeLabel(context, e.wire) ?? e.wire,
                    },
                    selected: _draft.jobTypes,
                    onChanged: (s) =>
                        setState(() => _draft = _draft.copyWith(jobTypes: s)),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  _ChipSection(
                    title: l.fieldLevel,
                    options: {
                      for (final e in ExperienceLevel.values)
                        e.wire: experienceLabel(context, e.wire) ?? e.wire,
                    },
                    selected: _draft.experienceLevels,
                    onChanged: (s) => setState(
                      () => _draft = _draft.copyWith(experienceLevels: s),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  _ChipSection(
                    title: l.fieldSchedulePattern,
                    options: {
                      for (final e in SchedulePattern.values)
                        e.wire: schedulePatternLabel(context, e.wire) ?? e.wire,
                    },
                    selected: _draft.schedulePatterns,
                    onChanged: (s) => setState(
                      () => _draft = _draft.copyWith(schedulePatterns: s),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  _ChipSection(
                    title: l.fieldFormalization,
                    options: {
                      for (final e in Formalization.values)
                        e.wire: formalizationLabel(context, e.wire) ?? e.wire,
                    },
                    selected: _draft.formalizations,
                    onChanged: (s) => setState(
                      () => _draft = _draft.copyWith(formalizations: s),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  _ChipSection(
                    title: l.driverLicenseLabel,
                    options: {for (final c in kDriverLicenseCategories) c: c},
                    selected: _draft.driverLicenses,
                    onChanged: (s) => setState(
                      () => _draft = _draft.copyWith(driverLicenses: s),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      l.fieldNightShift,
                      style: _sectionStyle(context),
                    ),
                    value: _draft.nightShift,
                    onChanged: (v) =>
                        setState(() => _draft = _draft.copyWith(nightShift: v)),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      l.fieldWomenFriendly,
                      style: _sectionStyle(context),
                    ),
                    value: _draft.womenFriendly,
                    onChanged: (v) => setState(
                      () => _draft = _draft.copyWith(womenFriendly: v),
                    ),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      l.fieldDisabilityFriendly,
                      style: _sectionStyle(context),
                    ),
                    value: _draft.disabilityFriendly,
                    onChanged: (v) => setState(
                      () => _draft = _draft.copyWith(disabilityFriendly: v),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  Text(l.sortBy, style: _sectionStyle(context)),
                  const SizedBox(height: AppSpacing.sm),
                  SizedBox(
                    height: 40,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: [
                        if (showLocal)
                          _Chip(
                            label: l.geoSortLocal,
                            selected: _draft.sort == SearchSort.local,
                            onTap: () => setState(
                              () => _draft = _draft.copyWith(
                                sort: SearchSort.local,
                              ),
                            ),
                          ),
                        _Chip(
                          label: l.sortNewest,
                          selected:
                              _draft.sort == SearchSort.newest ||
                              (!showLocal && _draft.sort == SearchSort.local),
                          onTap: () => setState(
                            () => _draft = _draft.copyWith(
                              sort: SearchSort.newest,
                            ),
                          ),
                        ),
                        _Chip(
                          label: l.sortSalaryHigh,
                          selected: _draft.sort == SearchSort.salaryHigh,
                          onTap: () => setState(
                            () => _draft = _draft.copyWith(
                              sort: SearchSort.salaryHigh,
                            ),
                          ),
                        ),
                        _Chip(
                          label: l.sortSalaryLow,
                          selected: _draft.sort == SearchSort.salaryLow,
                          onTap: () => setState(
                            () => _draft = _draft.copyWith(
                              sort: SearchSort.salaryLow,
                            ),
                          ),
                        ),
                        // Only meaningful once there is a home to measure
                        // from.
                        if (ref.watch(homePointProvider) != null)
                          _Chip(
                            label: l.sortNearest,
                            selected: _draft.sort == SearchSort.nearest,
                            onTap: () => setState(
                              () => _draft = _draft.copyWith(
                                sort: SearchSort.nearest,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  Text(l.postedWithinLabel, style: _sectionStyle(context)),
                  const SizedBox(height: AppSpacing.sm),
                  SizedBox(
                    height: 40,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      children: [
                        _Chip(
                          label: l.postedAny,
                          selected: _draft.postedWithin == null,
                          onTap: () => setState(
                            () => _draft = _draft.copyWith(
                              clearPostedWithin: true,
                            ),
                          ),
                        ),
                        for (final e in [
                          (1, l.posted1d),
                          (3, l.posted3d),
                          (7, l.posted7d),
                          (30, l.posted30d),
                        ])
                          _Chip(
                            label: e.$2,
                            selected: _draft.postedWithin == e.$1,
                            onTap: () => setState(
                              () =>
                                  _draft = _draft.copyWith(postedWithin: e.$1),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  Text(l.fieldJobTitle, style: _sectionStyle(context)),
                  const SizedBox(height: AppSpacing.sm),
                  OptionCheckList(
                    options: jobTitleOptions(l),
                    selected: _draft.titles,
                    onToggle: (t) => setState(
                      () => _draft = _draft.copyWith(
                        titles: _toggled(_draft.titles, t),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: OutlinedButton(
                      onPressed: () => setState(
                        () => _draft = SearchFilters(
                          query: _draft.query,
                        ).withDailyPay(daily),
                      ),
                      child: Text(l.reset),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    flex: 3,
                    child: JzPrimaryButton(
                      label: _count == null
                          ? l.applyFilters
                          : l.filterShowCount(_count!),
                      onPressed: () {
                        ref
                            .read(searchControllerProvider.notifier)
                            .applyFilters(_draft);
                        context.pop();
                      },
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

  TextStyle? _sectionStyle(BuildContext context) =>
      context.text.titleMedium?.copyWith(fontWeight: FontWeight.w700);
}

/// A labelled horizontal chip row with a leading "All" chip (clears the set).
class _ChipSection extends StatelessWidget {
  const _ChipSection({
    required this.title,
    required this.options,
    required this.selected,
    required this.onChanged,
  });

  final String title;
  final Map<String, String> options;
  final Set<String> selected;
  final ValueChanged<Set<String>> onChanged;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: context.text.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        SizedBox(
          height: 40,
          child: ListView(
            scrollDirection: Axis.horizontal,
            children: [
              _Chip(
                label: context.l10n.categoryAll,
                selected: selected.isEmpty,
                onTap: () => onChanged(const {}),
              ),
              for (final e in options.entries)
                _Chip(
                  label: e.value,
                  selected: selected.contains(e.key),
                  onTap: () {
                    final next = {...selected};
                    next.contains(e.key) ? next.remove(e.key) : next.add(e.key);
                    onChanged(next);
                  },
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({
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
        child: Container(
          alignment: Alignment.center,
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          decoration: BoxDecoration(
            color: selected ? colors.primary : colors.surfaceVariant,
            borderRadius: BorderRadius.circular(AppRadius.pill),
          ),
          child: Text(
            label,
            style: context.text.labelLarge?.copyWith(
              color: selected ? colors.onPrimary : colors.textPrimary,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ),
    );
  }
}

/// "Uyimdan masofa": any / 2 / 5 / 10 / 20 km. Without a home point the chips
/// are replaced by the prompt to set one — a radius around nothing would
/// silently filter by a guess.
class _RadiusSection extends ConsumerWidget {
  const _RadiusSection({required this.radiusKm, required this.onChanged});

  final int? radiusKm;
  final ValueChanged<int?> onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final colors = context.colors;
    final hasHome = ref.watch(homePointProvider) != null;
    final note = context.text.bodySmall?.copyWith(color: colors.textSecondary);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                l.radiusTitle,
                style: context.text.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            const Flexible(child: HomePointChip()),
          ],
        ),
        const SizedBox(height: AppSpacing.sm),
        if (!hasHome)
          Text(l.radiusNeedsHome, style: note)
        else ...[
          SizedBox(
            height: 40,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                _Chip(
                  label: l.radiusAny,
                  selected: radiusKm == null,
                  onTap: () => onChanged(null),
                ),
                for (final km in kCommuteRadiiKm)
                  _Chip(
                    label: l.radiusWithin('$km'),
                    selected: radiusKm == km,
                    onTap: () => onChanged(km),
                  ),
              ],
            ),
          ),
          if (radiusKm != null) ...[
            const SizedBox(height: AppSpacing.xs),
            Text(l.radiusPinnedOnly, style: note),
          ],
        ],
      ],
    );
  }
}

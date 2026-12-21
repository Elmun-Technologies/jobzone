import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/feedback/app_feedback.dart';
import '../../../core/utils/search_term.dart';
import '../../../core/utils/uzbekistan_regions.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/generated/app_localizations.dart';
import '../../../localization/l10n_extension.dart';
import '../application/local_area_controller.dart';
import '../domain/local_area.dart';

String _regionLabel(AppLocalizations l, String region) => switch (region) {
  'Toshkent shahri' => l.geoTashkentCity,
  'Toshkent viloyati' => l.geoTashkentRegion,
  'Andijon' => l.cityAndijan,
  "Farg'ona" => l.cityFergana,
  'Namangan' => l.cityNamangan,
  'Samarqand' => l.citySamarkand,
  'Buxoro' => l.cityBukhara,
  'Navoiy' => l.geoNavoi,
  'Qashqadaryo' => l.geoKashkadarya,
  'Surxondaryo' => l.geoSurkhandarya,
  'Jizzax' => l.geoJizzakh,
  'Sirdaryo' => l.geoSyrdarya,
  'Xorazm' => l.geoKhorezm,
  "Qoraqalpog'iston" => l.geoKarakalpakstan,
  _ => region,
};

/// Fits an Expanded in the home toolbar as well as a full-width search row.
class LocalAreaPicker extends ConsumerWidget {
  const LocalAreaPicker({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final area = ref.watch(localAreaProvider);
    final region = area == null
        ? l.geoNationwide
        : _regionLabel(l, area.region);
    final label = area?.district ?? region;
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: Semantics(
        button: true,
        label: l.geoAreaTitle,
        value: label == region ? region : '$label, $region',
        child: Material(
          color: context.colors.surfaceVariant,
          borderRadius: BorderRadius.circular(AppRadius.pill),
          child: InkWell(
            borderRadius: BorderRadius.circular(AppRadius.pill),
            onTap: () => showModalBottomSheet<void>(
              context: context,
              isScrollControlled: true,
              useRootNavigator: true,
              useSafeArea: true,
              builder: (sheet) => Padding(
                padding: EdgeInsets.only(
                  bottom: MediaQuery.viewInsetsOf(sheet).bottom,
                ),
                child: FractionallySizedBox(
                  heightFactor: .88,
                  child: SafeArea(
                    top: false,
                    child: LocalAreaOptions(
                      onSelected: () => Navigator.pop(sheet),
                    ),
                  ),
                ),
              ),
            ),
            child: ExcludeSemantics(
              child: Container(
                constraints: const BoxConstraints(minHeight: 48),
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      area == null ? Icons.public : Icons.place_outlined,
                      size: 18,
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    Flexible(
                      child: Text(
                        label,
                        style: context.text.labelLarge,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const Icon(Icons.expand_more, size: 18),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The same selection flow in onboarding and the in-app bottom sheet.
class LocalAreaOptions extends ConsumerStatefulWidget {
  const LocalAreaOptions({super.key, required this.onSelected});

  final VoidCallback onSelected;

  @override
  ConsumerState<LocalAreaOptions> createState() => _LocalAreaOptionsState();
}

class _LocalAreaOptionsState extends ConsumerState<LocalAreaOptions> {
  final _search = TextEditingController();
  String? _region;
  bool _locating = false;
  bool _failed = false;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _openRegion(String? value) {
    FocusScope.of(context).unfocus();
    _search.clear();
    setState(() => _region = value);
  }

  void _finish() {
    if (!mounted || ModalRoute.of(context)?.isCurrent == false) return;
    AppFeedback.select();
    widget.onSelected();
  }

  Future<void> _detect() async {
    setState(() {
      _locating = true;
      _failed = false;
    });
    final ok = await ref
        .read(localAreaControllerProvider.notifier)
        .useDeviceLocation();
    if (!mounted) return;
    setState(() {
      _locating = false;
      _failed = !ok;
    });
    if (ok) _finish();
  }

  Future<void> _select(LocalArea? area) async {
    await ref.read(localAreaControllerProvider.notifier).select(area);
    _finish();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final selection = ref.watch(localAreaControllerProvider);
    final current = ref.watch(localAreaProvider);
    final manual = selection.mode == LocalAreaMode.manual;
    final region = _region;
    final query = foldJobSearch(_search.text.trim());
    final options = <Widget>[];
    final check = Icon(
      Icons.check_circle_rounded,
      color: Theme.of(context).brightness == Brightness.dark
          ? context.colors.accent
          : context.colors.primary,
    );
    if (region == null && query.isEmpty) {
      final fallback = selection.area == null && current != null;
      options.addAll([
        ListTile(
          leading: Icon(_locating ? Icons.hourglass_top : Icons.my_location),
          title: Text(l.geoAutomatic),
          subtitle: Text(
            _failed
                ? l.geoUnavailable
                : fallback
                ? l.geoFallback
                : l.geoAutomaticHint,
            style: _failed ? TextStyle(color: context.colors.danger) : null,
          ),
          trailing: selection.mode == LocalAreaMode.automatic && current != null
              ? check
              : null,
          onTap: _locating ? null : _detect,
        ),
        ListTile(
          leading: const Icon(Icons.public),
          title: Text(l.geoNationwide),
          trailing: selection.mode == LocalAreaMode.nationwide ? check : null,
          onTap: () => _select(null),
        ),
        const Divider(),
      ]);
    }
    if (region != null && query.isEmpty) {
      options.add(
        ListTile(
          title: Text(l.geoAllDistricts),
          trailing:
              manual && current?.region == region && current?.district == null
              ? check
              : null,
          onTap: () => _select(LocalArea(region: region)),
        ),
      );
    }
    for (final entry in uzbekistanRegions.entries) {
      final name = entry.key;
      if (region != null && region != name) continue;
      final label = _regionLabel(l, name);
      final selected = manual && current?.region == name;
      if (region == null && foldJobSearch('$name $label').contains(query)) {
        options.add(
          ListTile(
            title: Text(label),
            subtitle: selected && current?.district != null
                ? Text(current!.district!)
                : null,
            trailing: selected ? check : const Icon(Icons.chevron_right),
            onTap: () => _openRegion(name),
          ),
        );
      }
      // A district can be found directly without knowing its parent region.
      if (region == null && query.isEmpty) continue;
      for (final district in entry.value) {
        if (!foldJobSearch(district).contains(query)) continue;
        options.add(
          ListTile(
            title: Text(district),
            subtitle: region == null ? Text(label) : null,
            trailing: selected && current?.district == district ? check : null,
            onTap: () => _select(LocalArea(region: name, district: district)),
          ),
        );
      }
    }

    return Column(
      children: [
        Row(
          children: [
            BackButton(
              onPressed: region == null
                  ? () => Navigator.maybePop(context)
                  : () => _openRegion(null),
            ),
            Expanded(
              child: Text(
                region == null ? l.geoAreaTitle : _regionLabel(l, region),
                style: context.text.titleLarge,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        Expanded(
          child: ListView(
            key: ValueKey(region),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            children: [
              Padding(
                padding: const EdgeInsets.all(AppSpacing.md),
                child: TextField(
                  controller: _search,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    hintText: l.searchLocationHint,
                    prefixIcon: const Icon(Icons.search_rounded),
                    suffixIcon: _search.text.isEmpty
                        ? null
                        : IconButton(
                            tooltip: l.clear,
                            icon: const Icon(Icons.clear),
                            onPressed: () => setState(_search.clear),
                          ),
                  ),
                ),
              ),
              if (options.isEmpty) Center(child: Text(l.noResultsTitle)),
              ...options,
              Padding(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: Text(
                  '© OCHA · HDX COD-AB 2026 · CC BY 3.0 IGO',
                  textAlign: TextAlign.center,
                  style: context.text.bodySmall?.copyWith(
                    color: context.colors.textSecondary,
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

import '../../hiring/journeys.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../core/feedback/app_feedback.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../geo/presentation/local_area_picker.dart';
import '../../jobs/domain/job.dart';
import '../../jobs/presentation/widgets/job_card.dart';
import '../application/recent_searches.dart';
import '../application/search_controller.dart';
import '../application/search_suggestions.dart';
import 'saved_searches_page.dart';
import 'widgets/filter_button.dart';
import 'widgets/job_pay_tabs.dart';
import 'widgets/search_empty.dart';

class SearchPage extends ConsumerStatefulWidget {
  const SearchPage({super.key});

  @override
  ConsumerState<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends ConsumerState<SearchPage> {
  late final TextEditingController _controller;
  late final bool _autofocus;
  final _focus = FocusNode();
  final _scroll = ScrollController();
  Timer? _debounce;

  @override
  void initState() {
    super.initState();
    final filters = ref.read(searchControllerProvider.notifier).filters;
    _controller = TextEditingController(text: filters.query);
    _autofocus = filters.query.isEmpty && filters.activeCount == 0;
    _focus.addListener(_refreshSuggestions);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _focus.dispose();
    _scroll.dispose();
    _controller.dispose();
    super.dispose();
  }

  void _refreshSuggestions() => setState(() {});

  void _startEdit() {
    _debounce?.cancel();
    if (_scroll.hasClients && _scroll.offset > 0) _scroll.jumpTo(0);
  }

  void _onChanged(String raw) {
    _startEdit();
    _refreshSuggestions();
    final query = searchLabel(raw);
    if (query.isEmpty) {
      ref.read(searchControllerProvider.notifier).setQuery('');
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 220), () {
      ref.read(searchControllerProvider.notifier).setQuery(query);
    });
  }

  void _submit(String raw) {
    _startEdit();
    final query = searchLabel(raw);
    _controller.value = TextEditingValue(
      text: query,
      selection: TextSelection.collapsed(offset: query.length),
    );
    _focus.unfocus();
    if (query.isNotEmpty) {
      AppFeedback.select();
      ref.read(recentSearchesProvider.notifier).add(query);
    }
    ref.read(searchControllerProvider.notifier).setQuery(query);
    _refreshSuggestions();
  }

  void _clear() {
    _startEdit();
    _controller.clear();
    _focus.requestFocus();
    ref.read(searchControllerProvider.notifier).setQuery('');
    _refreshSuggestions();
  }

  void _openFilters() {
    _startEdit();
    _focus.unfocus();
    // The filter sheet takes its draft from the shared search immediately.
    ref
        .read(searchControllerProvider.notifier)
        .setQuery(searchLabel(_controller.text));
    context.push(Routes.filter);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    ref.listen(currentUserIdProvider, (_, _) {
      _debounce?.cancel();
      _controller.clear();
    });
    final results = ref.watch(searchControllerProvider);
    final ctrl = ref.read(searchControllerProvider.notifier);
    final filters = ctrl.filters;
    final query = searchLabel(_controller.text);
    final browsing = query.isEmpty && filters.activeCount == 0;
    final history = ref.watch(recentSearchesProvider);
    final suggestions = (browsing || _focus.hasFocus && query.isNotEmpty)
        ? searchSuggestions(
            query: query,
            history: history,
            jobs: results.value ?? const [],
          )
        : const <SearchSuggestion>[];
    // Do not show a previous query's cards during either the debounce or I/O.
    final loading = results.isLoading || query != searchLabel(filters.query);
    final jobs = loading || results.hasError
        ? const <Job>[]
        : results.requireValue;
    final heading = context.text.titleMedium?.copyWith(
      fontWeight: FontWeight.w700,
    );

    final header = <Widget>[
      if ((query.isNotEmpty ||
              filters.activeCount > (filters.isDaily ? 1 : 0)) &&
          !_focus.hasFocus)
        Align(
          alignment: AlignmentDirectional.centerEnd,
          child: TextButton.icon(
            onPressed: () {
              _startEdit();
              ctrl.setQuery(query);
              saveCurrentSearch(context);
            },
            icon: const Icon(Icons.bookmark_add_outlined),
            label: Text(l.newSavedSearch),
          ),
        ),
      if (filters.isDaily && jobs.isNotEmpty)
        Text(
          l.jobsDailyNote,
          style: context.text.bodySmall?.copyWith(
            color: context.colors.textSecondary,
          ),
        ),
      if (browsing && history.isNotEmpty)
        _History(queries: history, onSelect: _submit),
      if (suggestions.isNotEmpty)
        _Suggestions(items: suggestions, onSelect: _submit),
      if (loading)
        const JobListSkeleton(count: 3, padding: EdgeInsets.zero)
      else if (results.hasError)
        JzErrorState(
          title: l.errorTitle,
          message: l.errUnknown,
          onRetry: ctrl.retry,
        )
      else if (jobs.isEmpty)
        SearchEmpty(onClearQuery: _clear)
      else
        Semantics(
          liveRegion: !browsing,
          header: true,
          child: Text(
            browsing ? l.recentJobs : l.filterShowCount(jobs.length),
            style: heading,
          ),
        ),
    ];

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.md),
              child: Row(
                children: [
                  JzCircleButton(
                    icon: Icons.arrow_back_rounded,
                    semanticLabel: MaterialLocalizations.of(
                      context,
                    ).backButtonTooltip,
                    onTap: () {
                      if (Navigator.of(context).canPop()) {
                        Navigator.of(context).maybePop();
                      } else {
                        context.go(Routes.home);
                      }
                    },
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: TextField(
                      controller: _controller,
                      focusNode: _focus,
                      autofocus: _autofocus,
                      textInputAction: TextInputAction.search,
                      onChanged: _onChanged,
                      onSubmitted: _submit,
                      decoration: InputDecoration(
                        hintText: l.searchFieldHint,
                        hintMaxLines: 1,
                        prefixIcon: MediaQuery.sizeOf(context).width < 380
                            ? null
                            : const Icon(Icons.search_rounded),
                        suffixIcon: _controller.text.isEmpty
                            ? null
                            : IconButton(
                                tooltip: l.clear,
                                icon: const Icon(Icons.cancel_rounded),
                                onPressed: _clear,
                              ),
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  FilterButton(count: filters.activeCount, onTap: _openFilters),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.lg,
                0,
                AppSpacing.lg,
                AppSpacing.sm,
              ),
              child: JobPayTabs(
                daily: filters.isDaily,
                onChanged: (daily) {
                  // Commit pending text and switch mode in one search.
                  _startEdit();
                  _focus.unfocus();
                  ctrl.applyFilters(
                    ctrl.filters.withDailyPay(daily).copyWith(query: query),
                  );
                },
              ),
            ),
            if (filters.isDaily) const JourneyLink(Journey.shifts),
            if (filters.useLocalOrder)
              const Padding(
                padding: EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.sm,
                ),
                child: LocalAreaPicker(),
              ),
            Expanded(
              child: ListView.separated(
                controller: _scroll,
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.lg,
                  0,
                  AppSpacing.lg,
                  AppSpacing.lg,
                ),
                itemCount: header.length + jobs.length,
                separatorBuilder: (_, _) =>
                    const SizedBox(height: AppSpacing.md),
                itemBuilder: (_, i) {
                  if (i < header.length) return header[i];
                  final job = jobs[i - header.length];
                  return JobCard(key: ValueKey(job.id), job: job);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _History extends ConsumerWidget {
  const _History({required this.queries, required this.onSelect});

  final List<String> queries;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final history = ref.read(recentSearchesProvider.notifier);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(l.searchRecentTitle, style: context.text.titleMedium),
            ),
            Flexible(
              child: Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: history.clear,
                  child: Text(l.searchClearHistory, textAlign: TextAlign.end),
                ),
              ),
            ),
          ],
        ),
        Wrap(
          spacing: AppSpacing.sm,
          children: [
            for (final q in queries)
              InputChip(
                key: ValueKey(q),
                avatar: const Icon(Icons.history_rounded, size: 18),
                label: Text(q, maxLines: 1, overflow: TextOverflow.ellipsis),
                deleteIcon: const Icon(Icons.close_rounded, size: 18),
                deleteButtonTooltipMessage: l.searchRemoveRecent(q),
                onDeleted: () => history.remove(q),
                onPressed: () => onSelect(q),
              ),
          ],
        ),
      ],
    );
  }
}

class _Suggestions extends StatelessWidget {
  const _Suggestions({required this.items, required this.onSelect});

  final List<SearchSuggestion> items;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(context.l10n.searchSuggestions, style: context.text.titleMedium),
        const SizedBox(height: AppSpacing.xs),
        Wrap(
          spacing: AppSpacing.sm,
          children: [
            for (final item in items)
              ActionChip(
                avatar: Icon(switch (item.kind) {
                  SuggestionKind.history => Icons.history_rounded,
                  SuggestionKind.title => Icons.work_outline_rounded,
                  SuggestionKind.company => Icons.business_rounded,
                }, size: 18),
                label: Text(
                  item.text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                onPressed: () => onSelect(item.text),
              ),
          ],
        ),
      ],
    );
  }
}

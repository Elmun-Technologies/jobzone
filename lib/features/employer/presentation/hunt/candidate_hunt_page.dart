import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../core/feedback/app_feedback.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../geo/application/local_area_controller.dart';
import '../../../geo/presentation/local_area_picker.dart';
import '../../data/candidate_hunt_repository.dart';
import '../../domain/candidate_hunt.dart';
import 'candidate_card.dart';

/// An employer can open this route directly, without first loading My jobs.
class CandidateHuntPage extends ConsumerWidget {
  const CandidateHuntPage({super.key, required this.jobId});

  final String jobId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final job = ref.watch(huntVacancyProvider(jobId));
    final vacancy = job.value;
    final fallback = vacancy != null && vacancy.area == null
        ? ref.watch(
            localAreaProvider.select(
              (area) => (region: area?.region, district: area?.district),
            ),
          )
        : null;
    final query = vacancy?.query(
      jobId,
      region: fallback?.region,
      district: fallback?.district,
    );

    void reload() {
      if (query != null) ref.invalidate(huntCandidatesProvider(query));
      ref.invalidate(huntVacancyProvider(jobId));
    }

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(
                title: l.huntTitle,
                actions: [
                  if (!Navigator.of(context).canPop())
                    JzCircleButton(
                      semanticLabel: l.navMyJobs,
                      icon: Icons.work_outline_rounded,
                      onTap: () => context.go(Routes.employerJobs),
                    ),
                  JzCircleButton(
                    semanticLabel: l.huntRefresh,
                    icon: Icons.refresh_rounded,
                    onTap: reload,
                  ),
                ],
              ),
            ),
            Expanded(
              child: job.when(
                skipLoadingOnRefresh: false,
                loading: () => const JzLoader(),
                error: (_, _) =>
                    JzErrorState(message: l.errUnknown, onRetry: reload),
                data: (owned) {
                  if (owned == null || query == null) {
                    return JzEmptyState(
                      icon: Icons.work_off_outlined,
                      title: l.huntUnavailable,
                      action: OutlinedButton(
                        onPressed: () => context.go(Routes.employerJobs),
                        child: Text(l.navMyJobs),
                      ),
                    );
                  }
                  return _Matches(
                    key: ValueKey(jobId),
                    query: query,
                    vacancy: owned,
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

class _Matches extends ConsumerStatefulWidget {
  const _Matches({super.key, required this.query, required this.vacancy});

  final HuntQuery query;
  final HuntVacancy vacancy;

  @override
  ConsumerState<_Matches> createState() => _MatchesState();
}

class _MatchesState extends ConsumerState<_Matches> {
  bool _localOnly = false;
  bool _busy = false;
  String? _pending;
  final _invited = <String>{};

  Future<bool> _confirm(HuntCandidate person) async {
    final l = context.l10n;
    return await showDialog<bool>(
          context: context,
          builder: (dialog) => AlertDialog(
            scrollable: true,
            title: Text(l.huntInviteTitle),
            content: Text(
              l.huntInviteBody(
                person.name ?? l.huntNameFallback,
                widget.vacancy.title,
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialog, false),
                child: Text(l.cancel),
              ),
              TextButton(
                onPressed: () => Navigator.pop(dialog, true),
                child: Text(l.huntInvite),
              ),
            ],
          ),
        ) ??
        false;
  }

  Future<void> _limit(int count) async {
    final l = context.l10n;
    final plans = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        scrollable: true,
        content: Text(
          count > 0 ? l.huntInviteLimit(count) : l.huntInviteLocked,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: Text(l.cancel),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(l.plansTitle),
          ),
        ],
      ),
    );
    if (mounted && plans == true) context.push(Routes.employerPlans);
  }

  Future<void> _invite(HuntCandidate person) async {
    if (_busy || _invited.contains(person.id)) return;
    _busy = true;
    final l = context.l10n;
    final jobId = widget.query.jobId;
    try {
      if (!await _confirm(person) || !mounted) return;
      setState(() => _pending = person.id);
      final result = await ref
          .read(candidateHuntRepositoryProvider)
          .invite(jobId, person.id);
      if (!mounted) return;
      setState(() {
        _pending = null;
        if (result is HuntInvited) _invited.add(person.id);
      });
      switch (result) {
        case HuntInvited():
          AppFeedback.confirmed();
        case HuntLimit(:final count):
          await _limit(count);
        case HuntUnavailable(:final vacancy):
          if (vacancy) {
            ref.invalidate(huntVacancyProvider(jobId));
          } else {
            ref.invalidate(huntCandidatesProvider(widget.query));
          }
          showInfoSnack(
            context,
            vacancy ? l.huntUnavailable : l.huntCandidateGone,
          );
      }
    } catch (_) {
      if (mounted) showErrorSnack(context, l.errUnknown);
    } finally {
      _busy = false;
      if (mounted && _pending != null) setState(() => _pending = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final results = ref.watch(huntCandidatesProvider(widget.query));
    final rows = results.isLoading || results.hasError
        ? const <HuntCandidate>[]
        : results.requireValue;
    final hasArea = widget.vacancy.area != null || widget.query.region != null;
    final matches = hasArea && _localOnly
        ? rows.where((p) => p.location != HuntLocation.none).toList()
        : rows;

    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        AppSpacing.xl,
      ),
      itemCount: 1 + (matches.isEmpty ? 1 : matches.length),
      itemBuilder: (context, index) {
        if (index == 0) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(widget.vacancy.title, style: context.text.headlineSmall),
              const SizedBox(height: AppSpacing.sm),
              if (widget.vacancy.area case final area?)
                Text(l.huntJobArea(area), style: context.text.titleSmall)
              else ...[
                Text(l.huntNoArea),
                const LocalAreaPicker(),
              ],
              const SizedBox(height: AppSpacing.sm),
              Text(
                l.huntIntro,
                style: context.text.bodyMedium?.copyWith(
                  color: context.colors.textSecondary,
                ),
              ),
              if (rows.isNotEmpty) ...[
                if (hasArea)
                  SwitchListTile.adaptive(
                    contentPadding: EdgeInsets.zero,
                    title: Text(l.huntLocalOnly),
                    value: _localOnly,
                    onChanged: (on) => setState(() => _localOnly = on),
                  ),
                Text(
                  l.huntCount(matches.length),
                  style: context.text.titleSmall,
                ),
              ],
            ],
          );
        }

        if (results.isLoading) return const JzLoader();
        if (results.hasError) {
          return JzErrorState(
            message: l.errUnknown,
            onRetry: () => ref.invalidate(huntCandidatesProvider(widget.query)),
          );
        }
        if (matches.isEmpty) {
          return JzEmptyState(
            icon: Icons.person_search_outlined,
            title: l.huntEmpty,
            message: rows.isNotEmpty ? l.huntLocalEmpty : l.huntEmptyDetails,
          );
        }

        final person = matches[index - 1];
        return Padding(
          key: ValueKey(person.id),
          padding: const EdgeInsets.only(top: AppSpacing.md),
          child: CandidateCard(
            candidate: person,
            invited: _invited.contains(person.id),
            sending: _pending == person.id,
            onInvite: _pending == null ? () => _invite(person) : null,
          ),
        );
      },
    );
  }
}

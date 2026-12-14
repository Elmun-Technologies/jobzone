import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../employer/data/wallet_repository.dart';
import '../../monetization/domain/promotion.dart' show formatUzs;
import '../data/ai_screening_repository.dart';
import '../domain/ai_screening.dart';
import 'screening_labels.dart';

/// A vacancy's AI screening for its owner (0121): the switch and the track,
/// the month's interviews and the Hamyon packs, then the ranking. The agent
/// only recommends; the employer decides. Twin of the web
/// `/employer/jobs/[id]/screening`.
class JobScreeningPage extends ConsumerWidget {
  const JobScreeningPage({super.key, required this.jobId});

  final String jobId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final async = ref.watch(jobScreeningProvider(jobId));

    void refresh() {
      ref.invalidate(jobScreeningProvider(jobId));
      ref.invalidate(screeningQuotaProvider);
    }

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.aiScrEmployerTitle),
            ),
            Expanded(
              child: async.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: refresh,
                ),
                data: (state) {
                  // Off for everyone and never set up here: nothing to show.
                  if (!state.quota.enabled && state.config == null) {
                    return JzEmptyState(
                      icon: Icons.auto_awesome_outlined,
                      title: l.aiScrOffTitle,
                      message: l.aiScrOffBody,
                    );
                  }
                  final counts = resultCounts(state.results);
                  return RefreshIndicator(
                    onRefresh: () async {
                      refresh();
                      await ref.read(jobScreeningProvider(jobId).future);
                    },
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.lg,
                        0,
                        AppSpacing.lg,
                        AppSpacing.xl,
                      ),
                      children: [
                        if (state.jobTitle.isNotEmpty) ...[
                          Text(
                            state.jobTitle,
                            style: context.text.titleMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                        ],
                        Text(
                          l.aiScrEmployerLead,
                          style: context.text.bodyMedium?.copyWith(
                            color: context.colors.textSecondary,
                          ),
                        ),
                        const SizedBox(height: AppSpacing.lg),
                        _SettingsCard(
                          // A saved change is a new form: its fields restart
                          // from what the server now holds.
                          key: ValueKey(
                            '${state.config?.trackCode}|'
                            '${state.config?.enabled}|'
                            '${state.config?.shortlistSize}',
                          ),
                          jobId: jobId,
                          state: state,
                          onSaved: refresh,
                        ),
                        const SizedBox(height: AppSpacing.lg),
                        _QuotaCard(quota: state.quota, onBought: refresh),
                        const SizedBox(height: AppSpacing.xl),
                        Text(
                          l.aiScrResultsTitle,
                          style: context.text.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        if (state.results.isEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: AppSpacing.md),
                            child: _Note(
                              title: l.aiScrResultsEmpty,
                              body: l.aiScrResultsEmptyHint,
                            ),
                          )
                        else ...[
                          Text(
                            l.aiScrResultsCounts(
                              counts.completed,
                              counts.inProgress,
                              counts.notTaken,
                            ),
                            style: context.text.bodySmall?.copyWith(
                              color: context.colors.textSecondary,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.md),
                          for (final r in state.results)
                            _ResultCard(
                              result: r,
                              onTap: () => context.push(
                                Routes.employerScreeningDetail(
                                  jobId,
                                  r.applicationId,
                                ),
                                extra: r.fullName,
                              ),
                            ),
                          const SizedBox(height: AppSpacing.sm),
                          Text(
                            l.aiScrDisclaimer,
                            style: context.text.bodySmall?.copyWith(
                              color: context.colors.textSecondary,
                            ),
                          ),
                        ],
                      ],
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

BoxDecoration _card(BuildContext context) => BoxDecoration(
  color: context.colors.surface,
  borderRadius: BorderRadius.circular(AppRadius.lg),
  border: Border.all(color: context.colors.cardBorder),
);

class _Note extends StatelessWidget {
  const _Note({required this.title, required this.body});
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: context.colors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: context.text.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            body,
            style: context.text.bodySmall?.copyWith(
              color: context.colors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}

// ── Settings ───────────────────────────────────────────────────────────────

const _shortlistSizes = [3, 5, 10];

class _SettingsCard extends ConsumerStatefulWidget {
  const _SettingsCard({
    super.key,
    required this.jobId,
    required this.state,
    required this.onSaved,
  });
  final String jobId;
  final JobScreeningState state;
  final VoidCallback onSaved;

  @override
  ConsumerState<_SettingsCard> createState() => _SettingsCardState();
}

class _SettingsCardState extends ConsumerState<_SettingsCard> {
  late bool _enabled = widget.state.config?.enabled ?? false;
  late String _track =
      widget.state.config?.trackCode ??
      suggestedTrack(widget.state.tracks, widget.state.categorySlug);
  late int _size = widget.state.config?.shortlistSize ?? 5;
  bool _busy = false;
  bool _locked = false;

  Future<void> _save() async {
    if (_busy || _track.isEmpty) return;
    setState(() {
      _busy = true;
      _locked = false;
    });
    final l = context.l10n;
    try {
      await ref
          .read(aiScreeningRepositoryProvider)
          .setJobScreening(
            widget.jobId,
            track: _track,
            enabled: _enabled,
            shortlistSize: _size,
          );
      if (!mounted) return;
      showSuccessSnack(context, _enabled ? l.aiScrSavedOn : l.aiScrSavedOff);
      widget.onSaved();
    } on ScreeningEmployerException catch (e) {
      if (!mounted) return;
      setState(() => _locked = e.error == ScreeningEmployerError.locked);
      showErrorSnack(context, screeningEmployerErrorLabel(l, e.error));
    } catch (_) {
      if (mounted) showErrorSnack(context, l.aiScrErrorFailed);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final locale = Localizations.localeOf(context).languageCode;
    final tracks = widget.state.tracks;
    ScreeningTrack? track;
    for (final t in tracks) {
      if (t.code == _track) track = t;
    }
    final sizes = _shortlistSizes.contains(_size)
        ? _shortlistSizes
        : ([..._shortlistSizes, _size]..sort());

    Widget label(String text) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.md, bottom: AppSpacing.sm),
      child: Text(
        text,
        style: context.text.labelLarge?.copyWith(fontWeight: FontWeight.w700),
      ),
    );

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: _card(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l.aiScrSettingsTitle,
            style: context.text.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          if (tracks.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: Text(
                l.aiScrNoTracks,
                style: context.text.bodyMedium?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
            )
          else ...[
            const SizedBox(height: AppSpacing.sm),
            // Not a SwitchListTile: a ListTile paints on the nearest Material,
            // which this card's own background would hide.
            MergeSemantics(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l.aiScrSettingEnabled,
                          style: context.text.bodyLarge,
                        ),
                        const SizedBox(height: AppSpacing.xxs),
                        Text(
                          l.aiScrSettingEnabledHint,
                          style: context.text.bodySmall?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Switch(
                    value: _enabled,
                    onChanged: _busy
                        ? null
                        : (v) => setState(() => _enabled = v),
                  ),
                ],
              ),
            ),
            label(l.aiScrSettingTrack),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                for (final t in tracks)
                  ChoiceChip(
                    label: Text(localName(t.name, locale, t.code)),
                    selected: t.code == _track,
                    onSelected: _busy
                        ? null
                        : (_) => setState(() => _track = t.code),
                  ),
              ],
            ),
            if (track != null) ...[
              const SizedBox(height: AppSpacing.sm),
              Text(
                [
                  l.aiScrTrackSteps(track.testSize, track.testMinutes),
                  if (track.competencies.isNotEmpty)
                    l.aiScrTrackCompetencies(
                      track.competencies
                          .map((c) => localName(c.name, locale, c.key))
                          .join(', '),
                    ),
                ].join(' '),
                style: context.text.bodySmall?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
            ],
            label(l.aiScrSettingShortlist),
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                for (final n in sizes)
                  ChoiceChip(
                    label: Text(l.aiScrSettingShortlistOption(n)),
                    selected: n == _size,
                    onSelected: _busy ? null : (_) => setState(() => _size = n),
                  ),
              ],
            ),
            if (_locked) ...[
              const SizedBox(height: AppSpacing.md),
              Text(
                l.aiScrErrorLockedHint,
                style: context.text.bodySmall?.copyWith(color: colors.danger),
              ),
            ],
            const SizedBox(height: AppSpacing.lg),
            JzPrimaryButton(
              label: l.aiScrSave,
              loading: _busy,
              onPressed: _save,
            ),
          ],
        ],
      ),
    );
  }
}

// ── Quota and packs ────────────────────────────────────────────────────────

class _QuotaCard extends ConsumerStatefulWidget {
  const _QuotaCard({required this.quota, required this.onBought});
  final ScreeningQuota quota;
  final VoidCallback onBought;

  @override
  ConsumerState<_QuotaCard> createState() => _QuotaCardState();
}

class _QuotaCardState extends ConsumerState<_QuotaCard> {
  int? _buying;

  Future<void> _buy(ScreeningPack pack) async {
    if (_buying != null) return;
    final l = context.l10n;
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        content: Text(l.aiScrPackConfirm(pack.size, formatUzs(pack.priceUzs))),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(l.aiScrPackConfirmNo),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l.aiScrPackConfirmYes),
          ),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _buying = pack.size);
    try {
      await ref.read(aiScreeningRepositoryProvider).buyPack(pack.size);
      ref.invalidate(walletProvider);
      if (!mounted) return;
      showSuccessSnack(context, l.aiScrPackBought(pack.size));
      widget.onBought();
    } on ScreeningEmployerException catch (e) {
      if (!mounted) return;
      if (e.error == ScreeningEmployerError.insufficientFunds) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(l.aiScrPackNoFunds),
              action: SnackBarAction(
                label: l.aiScrPackTopUp,
                onPressed: () => context.push(Routes.employerWallet),
              ),
            ),
          );
      } else {
        showErrorSnack(context, screeningEmployerErrorLabel(l, e.error));
      }
    } catch (_) {
      if (mounted) showErrorSnack(context, l.aiScrErrorFailed);
    } finally {
      if (mounted) setState(() => _buying = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final q = widget.quota;
    final left = q.interviewsLeft;
    final limit = q.monthlyLimit;

    Widget row(String name, String value) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.xs),
      child: Row(
        children: [
          Expanded(
            child: Text(
              name,
              style: context.text.bodyMedium?.copyWith(
                color: colors.textSecondary,
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.md),
          Text(
            value,
            style: context.text.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: _card(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l.aiScrQuotaTitle,
            style: context.text.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.end,
            spacing: AppSpacing.sm,
            children: [
              Text(
                left == null ? l.planUnlimited : '$left',
                style: context.text.headlineSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (left != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 4),
                  child: Text(
                    l.aiScrQuotaLeft,
                    style: context.text.bodyMedium?.copyWith(
                      color: colors.textSecondary,
                    ),
                  ),
                ),
            ],
          ),
          if (limit != null) row(l.aiScrQuotaMonth, '${q.used} / $limit'),
          row(l.aiScrQuotaPacks, '${q.packBalance}'),
          const SizedBox(height: AppSpacing.sm),
          Text(
            l.aiScrQuotaHint,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          if (q.enabled && q.packs.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.lg),
            Text(
              l.aiScrPacksTitle,
              style: context.text.labelLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            for (final p in q.packs)
              Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.lg,
                      vertical: AppSpacing.sm,
                    ),
                  ),
                  onPressed: _buying != null ? null : () => _buy(p),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          l.aiScrPackName(p.size),
                          style: context.text.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      if (_buying == p.size)
                        const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      else
                        Text(
                          formatUzs(p.priceUzs),
                          style: context.text.bodyMedium,
                        ),
                    ],
                  ),
                ),
              ),
          ],
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () => context.push(Routes.employerPlans),
              child: Text(l.aiScrPlansLink),
            ),
          ),
        ],
      ),
    );
  }
}

// ── Ranking ────────────────────────────────────────────────────────────────

/// "Strong / Worth a look / Weak" as a pill.
class RecommendationPill extends StatelessWidget {
  const RecommendationPill({super.key, required this.value});
  final Recommendation value;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final color = switch (value) {
      Recommendation.strong => colors.success,
      Recommendation.consider => colors.warning,
      Recommendation.weak => colors.textSecondary,
    };
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: 6,
      ),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(
        recommendationLabel(context.l10n, value),
        style: context.text.labelSmall?.copyWith(
          color: colors.textPrimary,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _Tag extends StatelessWidget {
  const _Tag(this.text);
  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xs,
      ),
      decoration: BoxDecoration(
        color: context.colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(text, style: context.text.labelSmall),
    );
  }
}

class _ResultCard extends StatelessWidget {
  const _ResultCard({required this.result, required this.onTap});
  final ScreeningResult result;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final r = result;
    final rec = r.recommendation;
    final done = r.status == ScreeningStatus.completed;
    final flags = knownFlags(r.flags);
    final rank = r.rank;
    final name = r.fullName.isEmpty ? l.aiScrCandidate : r.fullName;

    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Material(
        color: colors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          side: BorderSide(color: colors.cardBorder),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          // A candidate who never took it has nothing behind the card.
          onTap:
              r.status == ScreeningStatus.invited ||
                  r.status == ScreeningStatus.declined ||
                  r.status == ScreeningStatus.expired
              ? null
              : onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (rank != null)
                            Text(
                              l.aiScrRankLabel(rank),
                              style: context.text.labelSmall?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                          Text(
                            name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: context.text.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (done && r.overall != null) ...[
                      const SizedBox(width: AppSpacing.md),
                      Text(
                        scoreText(r.overall),
                        style: context.text.headlineSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: AppSpacing.sm),
                if (!done)
                  Text(
                    screeningStatusLabel(l, r.status),
                    style: context.text.bodySmall?.copyWith(
                      color: colors.textSecondary,
                    ),
                  )
                else ...[
                  Wrap(
                    spacing: AppSpacing.sm,
                    runSpacing: AppSpacing.sm,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      if (rec != null) RecommendationPill(value: rec),
                      if (r.shortlisted) _Tag(l.aiScrShortlisted),
                      _Tag(l.aiScrTestScore(scoreText(r.testScore))),
                      if (r.interviewScore != null)
                        _Tag(
                          l.aiScrInterviewScore(scoreText(r.interviewScore)),
                        ),
                      for (final f in flags) _Tag(screeningFlagLabel(l, f)),
                    ],
                  ),
                  if (r.summary.isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.sm),
                    Text(
                      r.summary,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ],
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

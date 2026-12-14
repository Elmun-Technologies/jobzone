import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../data/ai_screening_repository.dart';
import '../domain/ai_screening.dart';
import 'job_screening_page.dart' show RecommendationPill;
import 'screening_labels.dart';

/// One candidate's screening for the vacancy's owner: the overall score and
/// what it is made of, each competency with the agent's evidence, the test
/// answers and the interview's transcript. Twin of the web
/// `/employer/jobs/[id]/screening/[appId]`.
class ScreeningScorecardPage extends ConsumerWidget {
  const ScreeningScorecardPage({
    super.key,
    required this.jobId,
    required this.applicationId,
    this.candidateName,
  });

  final String jobId;
  final String applicationId;
  final String? candidateName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final async = ref.watch(screeningDetailProvider(applicationId));
    // The track's own names and order for the competencies.
    final tracks =
        ref.watch(jobScreeningProvider(jobId)).value?.tracks ??
        const <ScreeningTrack>[];
    final name = candidateName?.trim() ?? '';

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.aiScrScorecardTitle),
            ),
            Expanded(
              child: async.when(
                loading: () => const JzLoader(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () =>
                      ref.invalidate(screeningDetailProvider(applicationId)),
                ),
                data: (d) {
                  if (d == null) {
                    return JzEmptyState(
                      icon: Icons.fact_check_outlined,
                      title: l.aiScrResultsEmpty,
                    );
                  }
                  return _Scorecard(detail: d, tracks: tracks, name: name);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Scorecard extends StatelessWidget {
  const _Scorecard({
    required this.detail,
    required this.tracks,
    required this.name,
  });
  final ScreeningDetail detail;
  final List<ScreeningTrack> tracks;
  final String name;

  /// The competencies' names, and the order the track lists them in.
  ({Map<String, Map<String, String>> names, List<String> order}) _catalog() {
    final keys = {for (final s in detail.scores) s.key};
    for (final t in tracks) {
      final own = [for (final c in t.competencies) c.key];
      if (keys.isNotEmpty && keys.every(own.contains)) {
        return (
          names: {for (final c in t.competencies) c.key: c.name},
          order: own,
        );
      }
    }
    final names = <String, Map<String, String>>{};
    for (final t in tracks) {
      for (final c in t.competencies) {
        names.putIfAbsent(c.key, () => c.name);
      }
    }
    return (names: names, order: const []);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final d = detail;
    final locale = Localizations.localeOf(context).languageCode;
    final catalog = _catalog();
    final scores = [...d.scores];
    if (catalog.order.isNotEmpty) {
      scores.sort(
        (a, b) => catalog.order
            .indexOf(a.key)
            .compareTo(catalog.order.indexOf(b.key)),
      );
    }
    String competency(String key) =>
        localName(catalog.names[key] ?? const {}, locale, key);
    final rec = d.recommendation;
    final flags = knownFlags(d.flags);
    final done = d.status == ScreeningStatus.completed;

    Widget heading(String text) => Padding(
      padding: const EdgeInsets.only(top: AppSpacing.xl, bottom: AppSpacing.md),
      child: Text(
        text,
        style: context.text.titleMedium?.copyWith(fontWeight: FontWeight.w700),
      ),
    );

    Widget part(String label, double? v) => Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          Text(
            scoreText(v),
            style: context.text.titleLarge?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );

    return ListView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        AppSpacing.xl,
      ),
      children: [
        if (name.isNotEmpty) ...[
          Text(
            name,
            style: context.text.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
        ],
        if (!done)
          Text(
            screeningStatusLabel(l, d.status),
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          )
        else
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(AppRadius.lg),
              border: Border.all(color: colors.cardBorder),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    part(l.aiScrOverall, d.overall),
                    part(l.aiScrTestPart, d.testScore),
                    part(l.aiScrInterviewPart, d.interviewScore),
                  ],
                ),
                if (rec != null) ...[
                  const SizedBox(height: AppSpacing.md),
                  RecommendationPill(value: rec),
                ],
                if (d.summary.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.md),
                  Text(d.summary, style: context.text.bodyMedium),
                ],
                for (final f in flags) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Icon(
                          Icons.flag_outlined,
                          size: 16,
                          color: colors.textSecondary,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Expanded(
                        child: Text(
                          screeningFlagDetail(l, f),
                          style: context.text.bodySmall?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: AppSpacing.md),
                Text(
                  l.aiScrDisclaimer,
                  style: context.text.bodySmall?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        if (scores.isNotEmpty) ...[
          heading(l.aiScrCompetenciesTitle),
          for (final s in scores)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          competency(s.key),
                          style: context.text.titleSmall?.copyWith(
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Text(
                        '${s.score.round()} / 5',
                        style: context.text.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    child: LinearProgressIndicator(
                      value: (s.score / 5).clamp(0, 1).toDouble(),
                      minHeight: 6,
                      backgroundColor: colors.border,
                      color: colors.textPrimary,
                    ),
                  ),
                  if (s.evidence.isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      s.evidence,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ],
                ],
              ),
            ),
        ],
        if (d.test.isNotEmpty) ...[
          heading(l.aiScrTestTitle),
          for (var i = 0; i < d.test.length; i++)
            _TestRow(index: i, item: d.test[i]),
        ],
        if (d.transcript.isNotEmpty) ...[
          heading(l.aiScrTranscriptTitle),
          for (final t in d.transcript)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    t.fromCandidate ? l.aiScrCandidate : l.aiScrAgentName,
                    style: context.text.labelSmall?.copyWith(
                      color: colors.textSecondary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xxs),
                  Text(t.text, style: context.text.bodyMedium),
                ],
              ),
            ),
        ],
      ],
    );
  }
}

class _TestRow extends StatelessWidget {
  const _TestRow({required this.index, required this.item});
  final int index;
  final TestAnswer item;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final answered = item.answer != null && item.answer! >= 0;
    final right = answered && item.answer == item.correct;

    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  '${index + 1}. ${item.prompt}',
                  style: context.text.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Text(
                !answered
                    ? l.aiScrNoAnswer
                    : right
                    ? l.aiScrRight
                    : l.aiScrWrong,
                style: context.text.labelSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: right ? colors.success : colors.danger,
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          for (var o = 0; o < item.options.length; o++)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.xxs),
              child: Text(
                [
                  item.options[o],
                  if (o == item.correct) '(${l.aiScrCorrectAnswer})',
                  if (answered && o == item.answer && !right)
                    '(${l.aiScrCandidateAnswer})',
                ].join(' '),
                style: context.text.bodySmall?.copyWith(
                  color: o == item.correct || o == item.answer
                      ? colors.textPrimary
                      : colors.textSecondary,
                  fontWeight: o == item.correct
                      ? FontWeight.w600
                      : FontWeight.w400,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../data/ai_screening_repository.dart';
import '../domain/ai_screening.dart';
import 'screening_labels.dart';

/// The candidate's side of the AI screening (0121/0123): consent, a timed
/// test, then a written interview with the agent. Never a score: the result
/// belongs to the employer. Twin of the web
/// `/account/applications/[id]/screening`.
class CandidateScreeningPage extends ConsumerWidget {
  const CandidateScreeningPage({super.key, required this.applicationId});

  final String applicationId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final async = ref.watch(myScreeningProvider(applicationId));

    void refresh() {
      ref.invalidate(myScreeningProvider(applicationId));
      ref.invalidate(myScreeningsProvider);
    }

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.aiScrTitle),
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
                data: (screening) {
                  if (screening == null) {
                    return _Closed(
                      icon: Icons.lock_clock_outlined,
                      title: l.aiScrErrorClosed,
                    );
                  }
                  return Column(
                    children: [
                      _JobLine(screening: screening),
                      Expanded(
                        // A new step is a new screen: its state (chosen
                        // answers, typed text) must not leak into the next.
                        child: KeyedSubtree(
                          key: ValueKey((applicationId, screening.status)),
                          child: switch (screening.status) {
                            ScreeningStatus.invited => _Invitation(
                              applicationId: applicationId,
                              screening: screening,
                              onChanged: refresh,
                            ),
                            ScreeningStatus.testing => _TestStep(
                              applicationId: applicationId,
                              screening: screening,
                              onChanged: refresh,
                            ),
                            ScreeningStatus.interview => _Interview(
                              applicationId: applicationId,
                              screening: screening,
                              onChanged: refresh,
                            ),
                            ScreeningStatus.scoring ||
                            ScreeningStatus.completed => _Closed(
                              icon: Icons.check_circle_outline_rounded,
                              title: l.aiScrDoneTitle,
                              body: l.aiScrDoneBody,
                            ),
                            ScreeningStatus.declined => _Closed(
                              icon: Icons.do_not_disturb_alt_outlined,
                              title: l.aiScrDeclinedTitle,
                              body: l.aiScrDeclinedBody,
                            ),
                            ScreeningStatus.expired => _Closed(
                              icon: Icons.lock_clock_outlined,
                              title: l.aiScrExpiredTitle,
                              body: l.aiScrExpiredBody,
                            ),
                          },
                        ),
                      ),
                    ],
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

/// The vacancy this screening is for, under the title.
class _JobLine extends StatelessWidget {
  const _JobLine({required this.screening});
  final MyScreening screening;

  @override
  Widget build(BuildContext context) {
    final parts = [
      if (screening.jobTitle.isNotEmpty) screening.jobTitle,
      if (screening.companyName.isNotEmpty) screening.companyName,
    ];
    if (parts.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        AppSpacing.md,
      ),
      child: Text(
        parts.join(' · '),
        textAlign: TextAlign.center,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: context.text.bodyMedium?.copyWith(
          color: context.colors.textSecondary,
        ),
      ),
    );
  }
}

class _Closed extends StatelessWidget {
  const _Closed({required this.icon, required this.title, this.body});
  final IconData icon;
  final String title;
  final String? body;

  @override
  Widget build(BuildContext context) {
    return JzEmptyState(
      icon: icon,
      title: title,
      message: body,
      action: OutlinedButton(
        style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48)),
        onPressed: () => context.canPop()
            ? context.pop()
            : context.go(Routes.accountApplications),
        child: Text(context.l10n.aiScrBackToApplications),
      ),
    );
  }
}

// ── Invitation ─────────────────────────────────────────────────────────────

class _Invitation extends ConsumerStatefulWidget {
  const _Invitation({
    required this.applicationId,
    required this.screening,
    required this.onChanged,
  });
  final String applicationId;
  final MyScreening screening;
  final VoidCallback onChanged;

  @override
  ConsumerState<_Invitation> createState() => _InvitationState();
}

class _InvitationState extends ConsumerState<_Invitation> {
  bool _consented = false;
  String? _lang;
  bool _busy = false;

  Future<void> _run(Future<void> Function() call) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await call();
      // The step is taken: the buttons stay off until the next screen is in.
      widget.onChanged();
      return;
    } on ScreeningCandidateException catch (e) {
      if (!mounted) return;
      showErrorSnack(
        context,
        screeningCandidateErrorLabel(context.l10n, e.error),
      );
      // A closed or expired invitation is a different screen now.
      if (e.error != ScreeningCandidateError.failed) {
        widget.onChanged();
        return;
      }
    } catch (_) {
      if (mounted) showErrorSnack(context, context.l10n.aiScrErrorFailed);
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _decline() async {
    final l = context.l10n;
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.aiScrDeclineConfirm),
        content: Text(l.aiScrFairDecline),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(l.aiScrDeclineNo),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l.aiScrDeclineYes),
          ),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    await _run(
      () =>
          ref.read(aiScreeningRepositoryProvider).decline(widget.applicationId),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final s = widget.screening;
    final lang =
        _lang ?? screeningLangFor(Localizations.localeOf(context).languageCode);
    final expires = s.expiresAt;

    Widget step(IconData icon, String title, String body) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: colors.chipBackground,
              shape: BoxShape.circle,
            ),
            child: Icon(icon, size: 20, color: colors.textPrimary),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: context.text.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: AppSpacing.xxs),
                Text(
                  body,
                  style: context.text.bodyMedium?.copyWith(
                    color: colors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );

    Widget fair(String text) => Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Icon(
              Icons.check_rounded,
              size: 18,
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(child: Text(text, style: context.text.bodyMedium)),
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
        Text(l.aiScrIntroLead, style: context.text.bodyLarge),
        const SizedBox(height: AppSpacing.lg),
        step(
          Icons.checklist_rounded,
          l.aiScrStepTestTitle,
          l.aiScrStepTestBody(s.testSize, s.testMinutes),
        ),
        step(
          Icons.forum_outlined,
          l.aiScrStepInterviewTitle,
          l.aiScrStepInterviewBody,
        ),
        const SizedBox(height: AppSpacing.sm),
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
              Text(
                l.aiScrFairTitle,
                style: context.text.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              fair(l.aiScrPrivacyDecision),
              fair(l.aiScrFairQuestions),
              fair(l.aiScrPrivacyNotice),
              fair(l.aiScrFairDecline),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.lg),
        Text(
          l.aiScrLangLabel,
          style: context.text.titleSmall?.copyWith(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final (code, label) in [
              ('uz', l.aiScrLangUz),
              ('ru', l.aiScrLangRu),
            ])
              ChoiceChip(
                label: Text(label),
                selected: lang == code,
                onSelected: _busy ? null : (_) => setState(() => _lang = code),
              ),
          ],
        ),
        if (expires != null) ...[
          const SizedBox(height: AppSpacing.md),
          Text(
            l.aiScrExpiresOn(
              DateFormat.MMMd(
                Localizations.localeOf(context).toLanguageTag(),
              ).add_Hm().format(expires.toLocal()),
            ),
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ],
        const SizedBox(height: AppSpacing.md),
        CheckboxListTile(
          controlAffinity: ListTileControlAffinity.leading,
          contentPadding: EdgeInsets.zero,
          title: Text(l.aiScrPrivacyConsent, style: context.text.bodyMedium),
          value: _consented,
          onChanged: _busy
              ? null
              : (yes) => setState(() => _consented = yes == true),
        ),
        const SizedBox(height: AppSpacing.md),
        JzPrimaryButton(
          label: l.aiScrStart,
          loading: _busy,
          onPressed: !_consented
              ? null
              : () => _run(
                  () => ref
                      .read(aiScreeningRepositoryProvider)
                      .start(widget.applicationId, lang),
                ),
        ),
        const SizedBox(height: AppSpacing.sm),
        Center(
          child: TextButton(
            onPressed: _busy ? null : _decline,
            child: Text(l.aiScrDecline),
          ),
        ),
      ],
    );
  }
}

// ── Test ───────────────────────────────────────────────────────────────────

class _TestStep extends ConsumerStatefulWidget {
  const _TestStep({
    required this.applicationId,
    required this.screening,
    required this.onChanged,
  });
  final String applicationId;
  final MyScreening screening;
  final VoidCallback onChanged;

  @override
  ConsumerState<_TestStep> createState() => _TestStepState();
}

class _TestStepState extends ConsumerState<_TestStep> {
  final _chosen = <int, int>{};
  Timer? _timer;
  int _left = 0;
  bool _busy = false;
  bool _sent = false;

  /// The send the clock made by itself, once: if it fails (no network), the
  /// button stays for the candidate, without a retry every second.
  bool _autoSent = false;

  DateTime? get _deadline => widget.screening.test?.deadline;

  List<TestQuestion> get _questions =>
      widget.screening.test?.questions ?? const [];

  @override
  void initState() {
    super.initState();
    if (_deadline != null) {
      _left = secondsLeft(_deadline, ref.read(screeningNowProvider)());
      _timer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _tick() {
    if (!mounted) return;
    final left = secondsLeft(_deadline, ref.read(screeningNowProvider)());
    setState(() => _left = left);
    // Time is up: what is chosen so far is sent, as on paper.
    if (left == 0 && !_sent && !_autoSent) {
      _autoSent = true;
      _submit();
    }
  }

  Future<void> _submit() async {
    if (_busy || _sent) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(aiScreeningRepositoryProvider)
          .submitTest(
            widget.applicationId,
            testAnswers(_questions.length, _chosen),
          );
      _sent = true;
      _timer?.cancel();
      widget.onChanged();
    } on ScreeningCandidateException catch (e) {
      if (!mounted) return;
      showErrorSnack(
        context,
        screeningCandidateErrorLabel(context.l10n, e.error),
      );
      if (e.error != ScreeningCandidateError.failed) {
        _sent = true;
        _timer?.cancel();
        widget.onChanged();
      }
    } catch (_) {
      if (mounted) showErrorSnack(context, context.l10n.aiScrErrorFailed);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirmAndSubmit() async {
    final open = _questions.length - _chosen.length;
    if (open > 0) {
      final l = context.l10n;
      final yes = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          content: Text(l.aiScrUnanswered(open)),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: Text(l.aiScrKeepAnswering),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text(l.aiScrSubmitAnyway),
            ),
          ],
        ),
      );
      if (yes != true || !mounted) return;
    }
    await _submit();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final questions = _questions;
    final timed = _deadline != null;
    final over = timed && _left == 0;

    return Column(
      children: [
        Container(
          width: double.infinity,
          margin: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.md,
          ),
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(AppRadius.md),
            border: Border.all(color: colors.cardBorder),
          ),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: AppSpacing.md,
            runSpacing: AppSpacing.xs,
            children: [
              if (timed)
                Semantics(
                  liveRegion: over,
                  child: Text(
                    over
                        ? l.aiScrTimeUp
                        : l.aiScrTimeLeft(screeningClock(_left)),
                    style: context.text.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: _left <= 60 ? colors.danger : colors.textPrimary,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ),
              Text(
                l.aiScrAnsweredOf(_chosen.length, questions.length),
                style: context.text.bodyMedium?.copyWith(
                  color: colors.textSecondary,
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: questions.length,
            itemBuilder: (context, i) {
              final q = questions[i];
              return Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${i + 1}. ${q.prompt}',
                      style: context.text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    for (var o = 0; o < q.options.length; o++)
                      _Option(
                        label: q.options[o],
                        selected: _chosen[i] == o,
                        onTap: over || _busy
                            ? null
                            : () => setState(() => _chosen[i] = o),
                      ),
                  ],
                ),
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.sm,
            AppSpacing.lg,
            AppSpacing.lg,
          ),
          child: JzPrimaryButton(
            label: l.aiScrSubmitTest,
            loading: _busy,
            // Past the time there is nothing left to answer, so nothing to
            // confirm either.
            onPressed: over ? _submit : _confirmAndSubmit,
          ),
        ),
      ],
    );
  }
}

class _Option extends StatelessWidget {
  const _Option({required this.label, required this.selected, this.onTap});
  final String label;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Semantics(
        inMutuallyExclusiveGroup: true,
        checked: selected,
        button: true,
        enabled: onTap != null,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(AppRadius.md),
          child: Container(
            constraints: const BoxConstraints(minHeight: 48),
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.md,
              vertical: AppSpacing.md,
            ),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.md),
              border: Border.all(
                color: selected ? colors.textPrimary : colors.border,
                width: selected ? 1.5 : 1,
              ),
            ),
            child: Row(
              children: [
                JzRadio(selected: selected),
                const SizedBox(width: AppSpacing.md),
                Expanded(child: Text(label, style: context.text.bodyMedium)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ── Interview ──────────────────────────────────────────────────────────────

class _Interview extends ConsumerStatefulWidget {
  const _Interview({
    required this.applicationId,
    required this.screening,
    required this.onChanged,
  });
  final String applicationId;
  final MyScreening screening;
  final VoidCallback onChanged;

  @override
  ConsumerState<_Interview> createState() => _InterviewState();
}

class _InterviewState extends ConsumerState<_Interview> {
  late final List<TranscriptTurn> _turns = [...widget.screening.transcript];
  final _input = TextEditingController();
  final _scroll = ScrollController();
  bool _busy = false;
  bool _done = false;

  /// What to send again after a failed step ("" = just ask for the question).
  String? _retry;
  ScreeningCandidateError? _error;

  @override
  void initState() {
    super.initState();
    // Opening the screen starts or resumes: with no question waiting, ask for
    // one. A last answer the agent never replied to is sent again; the server
    // records the same answer once.
    final last = _turns.isEmpty ? null : _turns.last;
    if (last == null || last.fromCandidate) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _step(last?.text ?? '');
      });
    }
  }

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _toEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scroll.hasClients) return;
      _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  Future<void> _step(String answer) async {
    setState(() {
      _busy = true;
      _error = null;
      _retry = null;
    });
    _toEnd();
    try {
      final r = await ref
          .read(aiScreeningRepositoryProvider)
          .turn(widget.applicationId, answer);
      if (!mounted) return;
      setState(() {
        _busy = false;
        if (r.reply.isNotEmpty) {
          _turns.add(TranscriptTurn(fromCandidate: false, text: r.reply));
        }
        _done = r.done;
      });
      _toEnd();
      if (r.done) widget.onChanged();
    } on ScreeningCandidateException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e.error;
        // The same answer again is recorded once, so retrying never doubles it.
        if (e.error != ScreeningCandidateError.closed) _retry = answer;
      });
      _toEnd();
      if (e.error == ScreeningCandidateError.closed) widget.onChanged();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = ScreeningCandidateError.failed;
        _retry = answer;
      });
      _toEnd();
    }
  }

  void _send() {
    final answer = _input.text.trim();
    if (answer.isEmpty || _busy || _done) return;
    setState(
      () => _turns.add(TranscriptTurn(fromCandidate: true, text: answer)),
    );
    _input.clear();
    _step(answer);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final error = _error;
    final retry = _retry;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: Text(
            '${l.aiScrInterviewHint} ${l.aiScrPrivacyReminder}',
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
        ),
        Expanded(
          child: ListView(
            controller: _scroll,
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              for (final t in _turns) _Bubble(turn: t),
              if (_busy)
                Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.xs),
                  child: Row(
                    children: [
                      const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Flexible(
                        child: Text(
                          l.aiScrThinking,
                          style: context.text.bodySmall?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              if (error != null && error != ScreeningCandidateError.closed)
                Container(
                  margin: const EdgeInsets.only(top: AppSpacing.sm),
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.md,
                    vertical: AppSpacing.xs,
                  ),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    border: Border.all(color: colors.border),
                  ),
                  child: Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: AppSpacing.sm,
                    children: [
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          vertical: AppSpacing.sm,
                        ),
                        child: Text(
                          screeningCandidateErrorLabel(l, error),
                          style: context.text.bodyMedium,
                        ),
                      ),
                      if (retry != null)
                        TextButton(
                          onPressed: _busy ? null : () => _step(retry),
                          child: Text(l.aiScrRetry),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        if (_done)
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Row(
              children: [
                Icon(Icons.check_circle_outline_rounded, color: colors.success),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(l.aiScrDoneTitle, style: context.text.titleSmall),
                ),
              ],
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.sm,
              AppSpacing.sm,
              AppSpacing.md,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Expanded(
                  child: TextField(
                    controller: _input,
                    minLines: 1,
                    maxLines: 5,
                    maxLength: 2000,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: InputDecoration(
                      hintText: l.aiScrAnswerPlaceholder,
                      counterText: '',
                    ),
                    onSubmitted: (_) => _send(),
                  ),
                ),
                const SizedBox(width: AppSpacing.xs),
                JzCircleButton(
                  icon: Icons.send_rounded,
                  filled: true,
                  semanticLabel: l.aiScrSend,
                  onTap: _send,
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.turn});
  final TranscriptTurn turn;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final mine = turn.fromCandidate;
    final l = context.l10n;
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.md),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.82,
        ),
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.sm,
        ),
        decoration: BoxDecoration(
          color: mine ? colors.primary : colors.surfaceVariant,
          borderRadius: BorderRadius.circular(AppRadius.lg),
        ),
        child: Semantics(
          label: mine ? l.aiScrYou : l.aiScrAgentName,
          child: Text(
            turn.text,
            style: context.text.bodyMedium?.copyWith(
              color: mine ? colors.onPrimary : colors.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}

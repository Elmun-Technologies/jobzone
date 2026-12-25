import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../../app/router/routes.dart';
import '../../../core/feedback/app_feedback.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/generated/app_localizations.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../application/cv_providers.dart';
import '../data/profile_repository.dart';
import '../data/resume_agent_repository.dart';
import '../domain/resume_draft.dart';
import 'widgets/resume_sheet.dart';

enum _Stage { choose, consent, talk }

/// The résumé agent: it asks, the person answers in their own words, and the
/// résumé is written as they go; or it starts from a PDF or a photo of an old
/// one. Nothing is stored until the person has read it and saves.
class ResumeAgentPage extends ConsumerStatefulWidget {
  const ResumeAgentPage({super.key});

  @override
  ConsumerState<ResumeAgentPage> createState() => _ResumeAgentPageState();
}

class _ResumeAgentPageState extends ConsumerState<ResumeAgentPage> {
  final _input = TextEditingController();
  final _scroll = ScrollController();

  _Stage _stage = _Stage.choose;
  bool _byFile = false;
  ResumeDraft? _draft;
  final _messages = <AgentMessage>[];
  List<String> _options = const [];
  bool _done = false;
  bool _fromFile = false;
  bool _busy = false;
  bool _reading = false;
  bool _saving = false;
  ResumeAgentError? _error;

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  bool get _unsaved => _messages.any((m) => m.mine) || _fromFile;

  void _toEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scroll.hasClients) return;
      _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  /// One step: the last answer, or the file, goes to the agent.
  Future<void> _step({Uint8List? file, String? mimeType}) async {
    final locale = Localizations.localeOf(context).languageCode;
    final ready = context.l10n.resumeAgentReady;
    setState(() {
      _busy = true;
      _reading = file != null;
      _error = null;
      _options = const [];
    });
    _toEnd();
    final repo = ref.read(resumeAgentRepositoryProvider);
    try {
      final before = _draft ?? await repo.load();
      final reply = await repo.step(
        before,
        List.of(_messages),
        locale: locale,
        file: file,
        mimeType: mimeType,
      );
      if (!mounted) return;
      setState(() {
        _draft = reply.draft;
        _stage = _Stage.talk;
        _fromFile = _fromFile || file != null;
        if (reply.question.isNotEmpty) {
          _messages.add((mine: false, text: reply.question));
        } else if (_messages.isEmpty) {
          _messages.add((mine: false, text: ready));
        }
        _options = reply.options;
        _done = reply.done;
      });
      if (reply.done) AppFeedback.confirmed();
    } on ResumeAgentException catch (e) {
      if (mounted) setState(() => _error = e.error);
    } catch (_) {
      if (mounted) setState(() => _error = ResumeAgentError.failed);
    } finally {
      if (mounted) setState(() => _busy = false);
      _toEnd();
    }
  }

  void _answer(String text) {
    final said = text.trim();
    if (said.isEmpty || _busy || _done) return;
    // Shown at once, and still there if it has to be sent again.
    setState(() => _messages.add((mine: true, text: said)));
    _input.clear();
    _step();
  }

  void _start() => setState(() {
    _stage = _Stage.talk;
    _messages.add((mine: false, text: context.l10n.resumeAgentFirst));
  });

  Future<void> _pickPdf() async {
    final result = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['pdf'],
    );
    final file = result?.files.firstOrNull;
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (mounted) await _step(file: bytes, mimeType: 'application/pdf');
  }

  Future<void> _pickPhoto() async {
    // Scaled to what is readable: a phone's photo is many times that. Asking
    // for a quality also makes it a JPEG, whatever the phone stores.
    final picked = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 2200,
      maxHeight: 2200,
      imageQuality: 86,
    );
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (mounted) await _step(file: bytes, mimeType: _imageType(bytes));
  }

  static String _imageType(Uint8List b) =>
      b.length > 3 && b[0] == 0x89 && b[1] == 0x50 ? 'image/png' : 'image/jpeg';

  Future<void> _save() async {
    final draft = _draft;
    if (draft == null) return;
    setState(() => _saving = true);
    try {
      await ref.read(resumeAgentRepositoryProvider).save(draft);
      ref.invalidate(currentProfileProvider);
      ref.invalidate(skillsControllerProvider);
      ref.invalidate(experiencesControllerProvider);
      ref.invalidate(educationsControllerProvider);
      ref.invalidate(certificationsControllerProvider);
      if (!mounted) return;
      showSuccessSnack(context, context.l10n.resumeAgentSaved);
      context.pushReplacement(Routes.yourProfile);
    } on ResumeAgentException {
      if (mounted) showErrorSnack(context, context.l10n.errUnknown);
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _confirmLeave() async {
    final l = context.l10n;
    final leave = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.resumeAgentLeaveTitle),
        content: Text(l.resumeAgentLeaveBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l.resumeAgentLeave),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(l.resumeAgentStay),
          ),
        ],
      ),
    );
    if (leave == true && mounted) Navigator.of(context).pop();
  }

  void _preview(ResumeDraft draft) => showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (ctx) => SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: ResumeSheet(draft: draft),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return PopScope(
      canPop: !_unsaved,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) _confirmLeave();
      },
      child: Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(AppSpacing.lg),
                child: JzTopBar(title: l.sectionResume),
              ),
              Expanded(
                child: switch (_stage) {
                  _Stage.choose => _choose(l),
                  _Stage.consent => _consent(l),
                  _Stage.talk => _talk(l),
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _choose(AppLocalizations l) {
    void open(bool byFile) => setState(() {
      _byFile = byFile;
      _stage = _Stage.consent;
    });
    return ListView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        AppSpacing.xl,
      ),
      children: [
        Text(l.resumeAgentTitle, style: context.text.headlineSmall),
        const SizedBox(height: AppSpacing.sm),
        Text(
          l.resumeAgentSubtitle,
          style: context.text.bodyMedium?.copyWith(
            color: context.colors.textSecondary,
          ),
        ),
        const SizedBox(height: AppSpacing.xl),
        _Choice(
          icon: Icons.chat_bubble_outline_rounded,
          title: l.resumeAgentChat,
          help: l.resumeAgentChatHelp,
          accent: true,
          onTap: () => open(false),
        ),
        _Choice(
          icon: Icons.upload_file_rounded,
          title: l.resumeAgentFile,
          help: l.resumeAgentFileHelp,
          onTap: () => open(true),
        ),
        _Choice(
          icon: Icons.edit_outlined,
          title: l.resumeAgentForm,
          help: l.resumeAgentFormHelp,
          onTap: () => context.pushReplacement(Routes.yourProfile),
        ),
      ],
    );
  }

  Widget _consent(AppLocalizations l) => ListView(
    padding: const EdgeInsets.fromLTRB(
      AppSpacing.lg,
      0,
      AppSpacing.lg,
      AppSpacing.xl,
    ),
    children: [
      Text(
        _byFile ? l.resumeAgentFile : l.resumeAgentChat,
        style: context.text.headlineSmall,
      ),
      const SizedBox(height: AppSpacing.md),
      if (_busy)
        _Working(l.resumeAgentReading)
      else ...[
        if (_error != null) _Problem(text: _errorText(l), actions: const []),
        Text(
          l.resumeAgentConsent,
          style: context.text.bodyMedium?.copyWith(
            color: context.colors.textSecondary,
            height: 1.5,
          ),
        ),
        const SizedBox(height: AppSpacing.xl),
        if (_byFile) ...[
          JzPrimaryButton(
            label: l.resumeAgentPdf,
            icon: Icons.picture_as_pdf_rounded,
            onPressed: _pickPdf,
          ),
          const SizedBox(height: AppSpacing.sm),
          OutlinedButton.icon(
            onPressed: _pickPhoto,
            icon: const Icon(Icons.photo_outlined),
            label: Text(l.resumeAgentPhoto),
          ),
        ] else
          JzPrimaryButton(
            label: l.resumeAgentAgree,
            icon: Icons.auto_awesome_rounded,
            onPressed: _start,
          ),
      ],
    ],
  );

  String _errorText(AppLocalizations l) => switch (_error) {
    ResumeAgentError.unsupportedType => l.resumeAgentErrType,
    ResumeAgentError.fileTooLarge => l.resumeAgentErrSize,
    ResumeAgentError.limit => l.resumeAgentErrLimit,
    ResumeAgentError.unavailable => l.resumeAgentErrUnavailable,
    ResumeAgentError.failed || null => l.resumeAgentErrFailed,
  };

  Widget _talk(AppLocalizations l) {
    final draft = _draft;
    final hasResume = draft != null && !draft.isEmpty;
    final asked = _messages.where((m) => !m.mine).length;
    final canAnswer = !_done && !_busy && _error == null;

    return Column(
      children: [
        Expanded(
          child: ListView(
            controller: _scroll,
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              0,
              AppSpacing.lg,
              AppSpacing.lg,
            ),
            children: [
              for (final m in _messages) _Bubble(message: m),
              if (_busy)
                _Working(
                  _reading ? l.resumeAgentReading : l.resumeAgentThinking,
                ),
              if (_error != null && !_busy)
                _Problem(
                  text: _errorText(l),
                  actions: [
                    if (_error == ResumeAgentError.failed)
                      TextButton(onPressed: _step, child: Text(l.retry)),
                    if (hasResume)
                      TextButton(
                        onPressed: () => setState(() {
                          _error = null;
                          _done = true;
                        }),
                        child: Text(l.resumeAgentFinish),
                      ),
                    TextButton(
                      onPressed: () => context.push(Routes.yourProfile),
                      child: Text(l.resumeAgentForm),
                    ),
                  ],
                ),
              if (_done && draft != null) ...[
                const SizedBox(height: AppSpacing.sm),
                Text(
                  l.resumeAgentReady,
                  style: context.text.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  l.resumeAgentReadyHelp,
                  style: context.text.bodyMedium?.copyWith(
                    color: context.colors.textSecondary,
                  ),
                ),
                if (_fromFile) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    l.resumeAgentCheck,
                    style: context.text.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
                const SizedBox(height: AppSpacing.lg),
                ResumeSheet(draft: draft),
              ],
              if (canAnswer) ...[
                Wrap(
                  spacing: AppSpacing.sm,
                  runSpacing: AppSpacing.xs,
                  children: [
                    for (final o in _options)
                      ActionChip(label: Text(o), onPressed: () => _answer(o)),
                    if (_messages.length > 1)
                      ActionChip(
                        label: Text(l.resumeAgentSkip),
                        onPressed: () => _answer(l.resumeAgentSkipped),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
        if (_done && draft != null)
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: JzPrimaryButton(
              label: l.resumeAgentSave,
              loading: _saving,
              onPressed: _save,
            ),
          )
        else if (canAnswer)
          _composer(l, asked: asked, draft: hasResume ? draft : null),
      ],
    );
  }

  Widget _composer(
    AppLocalizations l, {
    required int asked,
    ResumeDraft? draft,
  }) => Padding(
    padding: const EdgeInsets.fromLTRB(
      AppSpacing.lg,
      AppSpacing.xs,
      AppSpacing.lg,
      AppSpacing.md,
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (draft != null)
          Wrap(
            spacing: AppSpacing.sm,
            children: [
              TextButton.icon(
                onPressed: () => _preview(draft),
                icon: const Icon(Icons.description_outlined, size: 18),
                label: Text(l.resumeAgentPreview),
              ),
              TextButton(
                onPressed: () => setState(() => _done = true),
                child: Text(l.resumeAgentFinish),
              ),
            ],
          ),
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(
              child: TextField(
                controller: _input,
                minLines: 1,
                maxLines: 5,
                maxLength: 1500,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  hintText: l.resumeAgentAnswerHint,
                  counterText: '',
                ),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            JzCircleButton(
              icon: Icons.send_rounded,
              filled: true,
              semanticLabel: l.resumeAgentSend,
              onTap: () => _answer(_input.text),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          l.resumeAgentCount(
            asked.clamp(1, kMaxAgentQuestions),
            kMaxAgentQuestions,
          ),
          style: context.text.bodySmall?.copyWith(
            color: context.colors.textSecondary,
          ),
        ),
      ],
    ),
  );
}

class _Choice extends StatelessWidget {
  const _Choice({
    required this.icon,
    required this.title,
    required this.help,
    required this.onTap,
    this.accent = false,
  });
  final IconData icon;
  final String title;
  final String help;
  final VoidCallback onTap;
  final bool accent;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final ink = accent ? colors.onGold : colors.textPrimary;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.md),
      child: Material(
        color: accent ? colors.accent : colors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          side: accent ? BorderSide.none : BorderSide(color: colors.border),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Row(
              children: [
                Icon(icon, color: ink),
                const SizedBox(width: AppSpacing.lg),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: context.text.titleSmall?.copyWith(
                          color: ink,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xxs),
                      Text(
                        help,
                        style: context.text.bodySmall?.copyWith(
                          color: accent ? ink : colors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: ink),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Working extends StatelessWidget {
  const _Working(this.label);
  final String label;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Row(
        children: [
          const SizedBox(
            width: 16,
            height: 16,
            child: CircularProgressIndicator(strokeWidth: 2),
          ),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(
              label,
              style: context.text.bodySmall?.copyWith(
                color: context.colors.textSecondary,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

class _Problem extends StatelessWidget {
  const _Problem({required this.text, required this.actions});
  final String text;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: const EdgeInsets.only(bottom: AppSpacing.md),
    padding: const EdgeInsets.all(AppSpacing.md),
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(AppRadius.md),
      border: Border.all(color: context.colors.border),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(text, style: context.text.bodyMedium),
        if (actions.isNotEmpty) Wrap(children: actions),
      ],
    ),
  );
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message});
  final AgentMessage message;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final mine = message.mine;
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
          label: mine ? l.resumeAgentYou : l.resumeAgentName,
          child: Text(
            message.text,
            style: context.text.bodyMedium?.copyWith(
              color: mine ? colors.onPrimary : colors.textPrimary,
            ),
          ),
        ),
      ),
    );
  }
}

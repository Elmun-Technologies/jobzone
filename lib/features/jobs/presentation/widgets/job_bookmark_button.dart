import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../feed/application/for_you_providers.dart';
import '../../../feed/domain/for_you.dart';
import '../../application/bookmarks_controller.dart';
import '../../domain/job.dart';
import 'bookmark_confirm_sheet.dart';

/// Shared by the vacancy card and the circular detail-header control.
class JobBookmarkButton extends ConsumerStatefulWidget {
  const JobBookmarkButton({
    super.key,
    required this.job,
    this.circular = false,
  });

  final Job job;
  final bool circular;

  @override
  ConsumerState<JobBookmarkButton> createState() => _JobBookmarkButtonState();
}

class _JobBookmarkButtonState extends ConsumerState<JobBookmarkButton> {
  bool _busy = false;

  Future<void> _change(bool saved) async {
    if (_busy) return;
    final job = widget.job;
    setState(() => _busy = true);
    try {
      if (saved && !widget.circular) {
        final confirmed = await showRemoveBookmarkSheet(context, job);
        if (!mounted || confirmed != true) return;
      }
      final result = await ref
          .read(bookmarksControllerProvider.notifier)
          .setSaved(job.id, save: !saved);
      if (!mounted || widget.job.id != job.id) return;
      switch (result) {
        case BookmarkResult.saved:
          ref
              .read(interestsProvider.notifier)
              .record(job.categoryName, ForYou.save);
          showSuccessSnack(context, context.l10n.jobSavedToast);
        case BookmarkResult.failed:
          showErrorSnack(context, context.l10n.errUnknown);
        case BookmarkResult.removed:
        case BookmarkResult.unchanged:
          break;
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final saved = ref.watch(
      bookmarksControllerProvider.select(
        (s) => s.value?.contains(widget.job.id) ?? false,
      ),
    );
    final reduce = MediaQuery.disableAnimationsOf(context);
    final icon = _busy
        ? Icons.hourglass_top_rounded
        : saved
        ? Icons.bookmark_rounded
        : Icons.bookmark_border_rounded;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final child = Icon(
      icon,
      key: ValueKey(icon),
      size: widget.circular ? 20 : 24,
      color: saved || widget.circular
          ? colors.textPrimary
          : colors.textSecondary,
    );
    return Semantics(
      button: true,
      toggled: saved,
      enabled: !_busy,
      label: saved ? context.l10n.removeBookmark : context.l10n.addBookmark,
      child: Material(
        color: widget.circular
            ? (dark ? colors.surfaceVariant : colors.surface)
            : Colors.transparent,
        shape: CircleBorder(
          side: widget.circular
              ? BorderSide(color: colors.border)
              : BorderSide.none,
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          enableFeedback: false,
          // Consume busy taps here so they do not open the card underneath.
          excludeFromSemantics: _busy,
          onTap: () => _change(saved),
          child: SizedBox.square(
            dimension: 48,
            child: Center(
              child: reduce
                  ? child
                  : AnimatedSwitcher(
                      duration: const Duration(milliseconds: 200),
                      switchInCurve: Curves.easeOutBack,
                      transitionBuilder: (child, animation) =>
                          ScaleTransition(scale: animation, child: child),
                      child: child,
                    ),
            ),
          ),
        ),
      ),
    );
  }
}

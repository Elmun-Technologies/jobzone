import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../domain/job.dart';
import '../../domain/job_source.dart';

/// Opens [uri] outside the app; a failure is a snack, not a crash.
Future<void> _openExternal(BuildContext context, Uri uri) async {
  final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
  if (!ok && context.mounted) {
    showErrorSnack(context, context.l10n.errUnknown);
  }
}

/// The apply bar's action on an imported vacancy (0110): write to the
/// employer on Telegram when the post named them, else open the original post.
class JobSourceButton extends StatelessWidget {
  const JobSourceButton({super.key, required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final tg = telegramContactUri(job.sourceContact);
    final target = tg ?? safeSourceUri(job.sourceUrl);
    return JzPrimaryButton(
      label: tg != null ? l.jobSourceTelegram : l.jobSourceOpen,
      onPressed: target == null ? null : () => _openExternal(context, target),
    );
  }
}

/// Where an imported vacancy came from, and that it is applied for there.
class JobSourceNote extends StatelessWidget {
  const JobSourceNote({super.key, required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final source = safeSourceUri(job.sourceUrl);
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: colors.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l.jobSourceNote(job.sourceName ?? ''),
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          if (source != null)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton.icon(
                onPressed: () => _openExternal(context, source),
                icon: const Icon(Icons.open_in_new_rounded, size: 18),
                label: Text(l.jobSourceOpen),
              ),
            ),
        ],
      ),
    );
  }
}

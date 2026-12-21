import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../domain/job.dart';

/// The only external action offered here is a direct employer chat.
class EmployerTelegramButton extends StatelessWidget {
  const EmployerTelegramButton({super.key, required this.contact});
  final Uri contact;

  @override
  Widget build(BuildContext context) => JzPrimaryButton(
    label: context.l10n.jobSourceTelegram,
    onPressed: () async {
      final ok = await launchUrl(contact, mode: LaunchMode.externalApplication);
      if (!ok && context.mounted) {
        showErrorSnack(context, context.l10n.errUnknown);
      }
    },
  );
}

String importedJobNotice(BuildContext context, Job job) {
  final source = job.sourceName?.trim() ?? '';
  final l = context.l10n;
  return source.isEmpty ? l.jobImportNoApply : l.jobSourceNote(source);
}

/// Attribution is informational. The original post is never a contact option.
class JobSourceNote extends StatelessWidget {
  const JobSourceNote({super.key, required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: colors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: colors.cardBorder),
      ),
      child: Text(
        importedJobNotice(context, job),
        style: context.text.bodySmall?.copyWith(color: colors.textSecondary),
      ),
    );
  }
}

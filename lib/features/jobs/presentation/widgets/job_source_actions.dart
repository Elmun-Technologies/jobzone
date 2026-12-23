import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../domain/job.dart';
import '../../domain/job_source.dart';

/// Opens the dialer or Telegram, and says so when the device has neither.
Future<void> openEmployerContact(BuildContext context, Uri contact) async {
  var ok = false;
  try {
    ok = await launchUrl(contact, mode: LaunchMode.externalApplication);
  } catch (_) {
    // No app takes the link: reported below.
  }
  if (!ok && context.mounted) {
    showErrorSnack(context, context.l10n.errUnknown);
  }
}

/// Calls the employer. The number is the label: a person may want to write it
/// down or dial it from another phone.
class EmployerCallButton extends StatelessWidget {
  const EmployerCallButton({super.key, required this.phone});
  final Uri phone;

  @override
  Widget build(BuildContext context) => JzPrimaryButton(
    icon: Icons.phone_rounded,
    label: readablePhone(phone),
    onPressed: () => openEmployerContact(context, phone),
  );
}

/// A direct chat with the employer. [secondary] when a call is offered above.
class EmployerTelegramButton extends StatelessWidget {
  const EmployerTelegramButton({
    super.key,
    required this.contact,
    this.secondary = false,
  });
  final Uri contact;
  final bool secondary;

  @override
  Widget build(BuildContext context) {
    void open() => openEmployerContact(context, contact);
    final label = context.l10n.jobSourceTelegram;
    return secondary
        ? OutlinedButton(onPressed: open, child: Text(label))
        : JzPrimaryButton(label: label, onPressed: open);
  }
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

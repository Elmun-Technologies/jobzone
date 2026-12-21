import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../../core/config/env.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';

/// Public links keep the current form intact, including before authentication.
class LegalLinks extends StatelessWidget {
  const LegalLinks({super.key, this.fullLabels = false});
  final bool fullLabels;

  Future<void> _open(BuildContext context, String path) async {
    final locale = Localizations.localeOf(context).languageCode;
    final uri = Uri.parse('${Env.webBaseUrl}/$locale/$path');
    try {
      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
    } catch (_) {
      // Device has no enabled browser.
    }
    if (context.mounted) showErrorSnack(context, context.l10n.errUnknown);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Wrap(
      children: [
        TextButton(
          onPressed: () => _open(context, 'terms'),
          child: Text(fullLabels ? l.termsReadFull : l.termsAndConditions),
        ),
        TextButton(
          onPressed: () => _open(context, 'privacy'),
          child: Text(fullLabels ? l.privacyReadFull : l.privacyPolicy),
        ),
        if (!fullLabels)
          Text(l.privacyAgeRule, style: Theme.of(context).textTheme.bodySmall),
      ],
    );
  }
}

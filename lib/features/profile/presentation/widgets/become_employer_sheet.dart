import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';

/// Profile → "Become an employer": says what changes before a job seeker
/// turns their account into an employer account, then opens the
/// create-company page. Nothing changes here — the role flips only once the
/// company is created there, so backing out keeps the account a seeker.
Future<void> showBecomeEmployerSheet(BuildContext context) async {
  final go = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
    ),
    builder: (c) => const BecomeEmployerSheet(),
  );
  if (go == true && context.mounted) context.push(Routes.employerOnboard);
}

class BecomeEmployerSheet extends StatelessWidget {
  const BecomeEmployerSheet({super.key});

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final points = [
      (Icons.business_center_outlined, l.becomeEmployerPointCompany),
      (Icons.swap_horiz_rounded, l.becomeEmployerPointSwitch),
      (Icons.person_add_alt_1_outlined, l.becomeEmployerPointSeparate),
    ];
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.xl,
          AppSpacing.sm,
          AppSpacing.xl,
          AppSpacing.xl,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.border,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.xl),
            Text(
              l.becomeEmployerTitle,
              style: context.text.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: AppSpacing.lg),
            for (final (icon, text) in points) ...[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(icon, size: 22, color: colors.accent),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(child: Text(text, style: context.text.bodyMedium)),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
            ],
            const SizedBox(height: AppSpacing.sm),
            JzPrimaryButton(
              label: l.becomeEmployerContinue,
              onPressed: () => Navigator.pop(context, true),
            ),
            const SizedBox(height: AppSpacing.sm),
            Center(
              child: TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: Text(l.cancel),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

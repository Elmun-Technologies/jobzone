import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';

/// Where a published vacancy goes, said before the employer presses
/// Publish: the app and site feed plus the three kinds of Telegram channel
/// (0101). Each channel only exists once the team connects it, which the hint
/// says rather than promising a channel that may not be there.
class JobReachCard extends StatelessWidget {
  const JobReachCard({super.key});

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final rows = [
      (Icons.phone_iphone_rounded, l.postReachApp),
      (Icons.campaign_outlined, l.postReachMain),
      (Icons.work_outline_rounded, l.postReachTrade),
      (Icons.place_outlined, l.postReachRegion),
    ];
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l.postReachTitle,
            style: context.text.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          for (final (icon, label) in rows)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
              child: Row(
                children: [
                  Icon(icon, size: 18, color: colors.primary),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(child: Text(label, style: context.text.bodyMedium)),
                ],
              ),
            ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            l.postReachHint,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              style: TextButton.styleFrom(padding: EdgeInsets.zero),
              onPressed: () => context.push(Routes.telegramChannels),
              child: Text(l.postReachChannels),
            ),
          ),
        ],
      ),
    );
  }
}

class JobDropdown extends StatelessWidget {
  const JobDropdown({
    super.key,
    required this.label,
    required this.value,
    required this.items,
    required this.onChanged,
  });

  final String label;
  final String? value;
  final Map<String, String> items;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        DropdownButtonFormField<String>(
          initialValue: value,
          isExpanded: true,
          hint: Text(l.selectOption),
          items: [
            for (final e in items.entries)
              DropdownMenuItem(value: e.key, child: Text(e.value)),
          ],
          onChanged: onChanged,
        ),
      ],
    );
  }
}

/// Collapsible card section for the post-job form. Wraps children in an
/// [ExpansionTile] inside a [Card] so the form stays scannable.
class JobFormSection extends StatelessWidget {
  const JobFormSection({
    super.key,
    required this.title,
    required this.children,
    this.why,
    this.initiallyExpanded = false,
  });

  final String title;

  /// Why the section is asked, shown under its title so the reason is read
  /// before the fields are.
  final String? why;
  final List<Widget> children;
  final bool initiallyExpanded;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        title: Text(
          title,
          style: context.text.titleSmall?.copyWith(fontWeight: FontWeight.w700),
        ),
        subtitle: why == null
            ? null
            : Padding(
                padding: const EdgeInsets.only(top: AppSpacing.xxs),
                child: Text(
                  why!,
                  style: context.text.bodySmall?.copyWith(
                    color: context.colors.textSecondary,
                  ),
                ),
              ),
        initiallyExpanded: initiallyExpanded,
        // Keep the fields mounted while collapsed so their FormFields still
        // register with the Form — otherwise validators (e.g. required salary)
        // are silently skipped and a job publishes with the field empty.
        maintainState: true,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              0,
              AppSpacing.lg,
              AppSpacing.lg,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: children,
            ),
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';

import '../../theme/app_spacing.dart';
import '../../theme/app_theme.dart';

/// A grouped list: rows on one lifted, rounded charcoal card, separated by
/// hairlines inset to the text column (the settings pattern people already
/// know from their phone and their banking apps).
class JzGroup extends StatelessWidget {
  const JzGroup({super.key, required this.children, this.title});

  final List<Widget> children;

  /// Optional small grey caption above the card.
  final String? title;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (title != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.xs,
              0,
              AppSpacing.xs,
              AppSpacing.sm,
            ),
            child: Text(
              title!,
              style: context.text.labelLarge?.copyWith(
                color: colors.textSecondary,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        Container(
          decoration: BoxDecoration(
            color: colors.surface,
            borderRadius: BorderRadius.circular(AppRadius.xl),
            border: dark ? null : Border.all(color: colors.border),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              for (final (i, c) in children.indexed)
                _Divided(divider: i > 0, child: c),
            ],
          ),
        ),
      ],
    );
  }
}

class _Divided extends InheritedWidget {
  const _Divided({required this.divider, required super.child});
  final bool divider;

  static bool of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<_Divided>()?.divider ?? false;

  @override
  bool updateShouldNotify(_Divided old) => old.divider != divider;
}

/// One row of a [JzGroup]: an icon, the label (and an optional grey
/// subtitle), then either a [trailing] widget or a value pill + chevron.
class JzGroupTile extends StatelessWidget {
  const JzGroupTile({
    super.key,
    required this.icon,
    required this.label,
    this.subtitle,
    this.value,
    this.trailing,
    this.onTap,
    this.danger = false,
  });

  final IconData icon;
  final String label;
  final String? subtitle;

  /// Shown as a small raised pill before the chevron ("Qorong'i ›", "3 ›").
  final String? value;

  /// Replaces the value pill and chevron (e.g. a switch).
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final iconColor = danger
        ? colors.danger
        : (dark ? colors.accent : colors.textPrimary);
    final divider = _Divided.of(context);
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.only(left: AppSpacing.lg),
        child: Row(
          children: [
            Icon(icon, size: 22, color: iconColor),
            const SizedBox(width: AppSpacing.lg),
            Expanded(
              child: Container(
                constraints: const BoxConstraints(minHeight: 60),
                padding: const EdgeInsets.fromLTRB(
                  0,
                  AppSpacing.md,
                  AppSpacing.md,
                  AppSpacing.md,
                ),
                decoration: BoxDecoration(
                  border: divider
                      ? Border(top: BorderSide(color: colors.border))
                      : null,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            label,
                            style: context.text.bodyLarge?.copyWith(
                              fontWeight: FontWeight.w500,
                              color: danger ? colors.danger : null,
                            ),
                          ),
                          if (subtitle != null) ...[
                            const SizedBox(height: 2),
                            Text(
                              subtitle!,
                              style: context.text.bodySmall?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    if (trailing != null)
                      trailing!
                    else if (onTap != null)
                      _ValueChevron(value: value),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ValueChevron extends StatelessWidget {
  const _ValueChevron({this.value});
  final String? value;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final chevron = Icon(
      Icons.chevron_right_rounded,
      size: 22,
      color: colors.textSecondary,
    );
    if (value == null) return chevron;
    return Container(
      padding: const EdgeInsets.fromLTRB(AppSpacing.md, 6, AppSpacing.xs, 6),
      decoration: BoxDecoration(
        color: colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 120),
            child: Text(
              value!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: context.text.labelLarge?.copyWith(
                color: colors.textPrimary,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          Icon(
            Icons.chevron_right_rounded,
            size: 18,
            color: colors.textPrimary,
          ),
        ],
      ),
    );
  }
}

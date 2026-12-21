import 'package:flutter/material.dart';

import '../../../../core/feedback/app_feedback.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';

/// Mutually exclusive rate modes shared by search, map, and saved searches.
/// Keep the entire 48dp segment tappable even when the visual pill is inset.
class JobPayTabs extends StatelessWidget {
  const JobPayTabs({
    super.key,
    required this.daily,
    required this.onChanged,
    this.floating = false,
  });

  final bool daily;
  final ValueChanged<bool>? onChanged;
  final bool floating;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Material(
      color: floating ? colors.surface : colors.surfaceVariant,
      shape: const StadiumBorder(),
      elevation: floating ? 3 : 0,
      shadowColor: Colors.black38,
      child: Row(
        children: [
          for (final (value, label) in [
            (false, l.jobsRegular),
            (true, l.jobsDaily),
          ])
            Expanded(
              child: Semantics(
                button: true,
                selected: daily == value,
                hint: value ? l.jobsDailyNote : null,
                child: InkWell(
                  customBorder: const StadiumBorder(),
                  onTap: onChanged == null
                      ? null
                      : () {
                          if (daily == value) return;
                          AppFeedback.select();
                          onChanged!(value);
                        },
                  child: Padding(
                    padding: const EdgeInsets.all(4),
                    child: Ink(
                      decoration: ShapeDecoration(
                        shape: const StadiumBorder(),
                        color: daily == value
                            ? colors.textPrimary
                            : Colors.transparent,
                      ),
                      child: Container(
                        alignment: Alignment.center,
                        constraints: const BoxConstraints(minHeight: 40),
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.sm,
                          vertical: AppSpacing.xs,
                        ),
                        child: Text(
                          label,
                          textAlign: TextAlign.center,
                          style: context.text.labelLarge?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: daily == value
                                ? colors.surface
                                : colors.textPrimary,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

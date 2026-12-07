import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../domain/application.dart';
import '../util/status_label.dart';

/// An application's status history, newest first — a dot in the status's
/// colour, its label, and when it happened ("07.12.2026 · 14:05", the same
/// day-first date the web shows).
///
/// Shared by the seeker's application page and the employer's applicant
/// page: both read the same `application_status_history` rows.
class StatusTimeline extends StatelessWidget {
  const StatusTimeline({super.key, required this.events});

  /// Oldest first, as the table orders them.
  final List<StatusEvent> events;

  static String _when(DateTime t) {
    final d = t.toLocal();
    String two(int v) => v.toString().padLeft(2, '0');
    return '${two(d.day)}.${two(d.month)}.${d.year} · '
        '${two(d.hour)}:${two(d.minute)}';
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final rows = events.reversed.toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < rows.length; i++)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // The rail: a dot per step, joined by a hairline.
                SizedBox(
                  width: 16,
                  child: Column(
                    children: [
                      const SizedBox(height: 6),
                      Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          color: applicationStatusColor(
                            context,
                            rows[i].status,
                          ),
                          shape: BoxShape.circle,
                        ),
                      ),
                      if (i < rows.length - 1)
                        Expanded(
                          child: Container(
                            width: 1.5,
                            margin: const EdgeInsets.symmetric(vertical: 4),
                            color: colors.border,
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          applicationStatusLabel(context, rows[i].status),
                          style: context.text.bodyLarge?.copyWith(
                            fontWeight: i == 0
                                ? FontWeight.w600
                                : FontWeight.w400,
                          ),
                        ),
                        Text(
                          _when(rows[i].changedAt),
                          style: context.text.bodySmall?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                        if (rows[i].note?.trim().isNotEmpty ?? false)
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Text(
                              rows[i].note!.trim(),
                              style: context.text.bodySmall,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

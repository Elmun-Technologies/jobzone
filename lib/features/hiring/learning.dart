part of 'journeys.dart';

class _Lessons extends ConsumerStatefulWidget {
  const _Lessons(this.passes);
  final List<RowData> passes;
  @override
  ConsumerState<_Lessons> createState() => _LessonsState();
}

class _LessonsState extends ConsumerState<_Lessons> {
  bool pending = false;
  Future<void> answer(String id, int choice) async {
    if (pending) return;
    setState(() => pending = true);
    bool? ok;
    try {
      ok = await ref
          .read(supabaseClientProvider)
          .rpc('complete_lesson', params: {'p_course': id, 'p_answer': choice});
    } catch (_) {
      ok = null;
    }
    if (!mounted) return;
    setState(() => pending = false);
    if (ok == true) {
      AppFeedback.confirmed();
      ref.invalidate(journeyRows(Journey.learn));
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            ok == false ? context.l10n.journeyWrong : context.l10n.journeyRetry,
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final courses = [
      (
        'spreadsheet',
        l.journeySpreadsheet,
        l.journeySpreadsheetQ,
        [
          l.journeySpreadsheetA0,
          l.journeySpreadsheetA1,
          l.journeySpreadsheetA2,
        ],
      ),
      (
        'safety',
        l.journeySafety,
        l.journeySafetyQ,
        [l.journeySafetyA0, l.journeySafetyA1, l.journeySafetyA2],
      ),
      (
        'service',
        l.journeyService,
        l.journeyServiceQ,
        [l.journeyServiceA0, l.journeyServiceA1, l.journeyServiceA2],
      ),
      (
        'shift',
        l.journeyShiftLesson,
        l.journeyShiftQ,
        [l.journeyShiftA0, l.journeyShiftA1, l.journeyShiftA2],
      ),
      (
        'privacy',
        l.journeyPrivacy,
        l.journeyPrivacyQ,
        [l.journeyPrivacyA0, l.journeyPrivacyA1, l.journeyPrivacyA2],
      ),
    ];
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(l.journeyLearnInfo),
        ...courses.map((c) {
          final pass = widget.passes
              .where((r) => r['course'] == c.$1)
              .firstOrNull;
          return Card(
            margin: const EdgeInsets.only(top: 12),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                spacing: 8,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(c.$2, style: Theme.of(context).textTheme.titleLarge),

                  if (pass != null) ...[
                    Text('✓ Yolla · ${l.journeyCertificate}'),
                    Text(localStamp(DateTime.parse(pass['completed_at']))),
                    SelectableText(pass['id']),
                  ] else ...[
                    Text(c.$3),
                    for (final (index, option) in c.$4.indexed)
                      OutlinedButton(
                        onPressed: pending
                            ? null
                            : () => answer(c.$1, index + 1),
                        child: Text(option),
                      ),
                  ],
                ],
              ),
            ),
          );
        }),
      ],
    );
  }
}

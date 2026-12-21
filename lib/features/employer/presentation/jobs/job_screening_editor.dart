import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../jobs/domain/screening_question.dart';

/// Repeatable editor for a job's screening questions. Emits a new list on
/// every change; empty-label rows are dropped on submit.
class JobScreeningEditor extends StatelessWidget {
  const JobScreeningEditor({
    super.key,
    required this.questions,
    required this.onChanged,
  });

  final List<ScreeningQuestion> questions;
  final ValueChanged<List<ScreeningQuestion>> onChanged;

  void _set(int i, ScreeningQuestion q) => onChanged([...questions]..[i] = q);
  void _removeAt(int i) => onChanged([...questions]..removeAt(i));
  void _add() => onChanged([
    ...questions,
    ScreeningQuestion(
      id: 'q${DateTime.now().microsecondsSinceEpoch}',
      label: '',
    ),
  ]);

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var i = 0; i < questions.length; i++)
          Padding(
            key: ValueKey(questions[i].id),
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        initialValue: questions[i].label,
                        decoration: InputDecoration(
                          hintText: l.questionTextHint,
                          isDense: true,
                        ),
                        onChanged: (v) =>
                            _set(i, questions[i].copyWith(label: v)),
                      ),
                    ),
                    IconButton(
                      tooltip: l.remove,
                      icon: const Icon(Icons.close_rounded),
                      onPressed: () => _removeAt(i),
                    ),
                  ],
                ),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: questions[i].type,
                        isDense: true,
                        items: [
                          DropdownMenuItem(
                            value: 'text',
                            child: Text(l.qTypeText),
                          ),
                          DropdownMenuItem(
                            value: 'yesno',
                            child: Text(l.qTypeYesNo),
                          ),
                          DropdownMenuItem(
                            value: 'number',
                            child: Text(l.qTypeNumber),
                          ),
                          DropdownMenuItem(
                            value: 'multiple_choice',
                            child: Text(l.qTypeMultipleChoice),
                          ),
                        ],
                        onChanged: (v) =>
                            _set(i, questions[i].copyWith(type: v ?? 'text')),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    FilterChip(
                      label: Text(l.questionRequired),
                      selected: questions[i].required,
                      onSelected: (v) =>
                          _set(i, questions[i].copyWith(required: v)),
                    ),
                  ],
                ),
                // Options editor for multiple_choice type
                if (questions[i].type == 'multiple_choice') ...[
                  const SizedBox(height: AppSpacing.sm),
                  for (var j = 0; j < questions[i].options.length; j++)
                    Padding(
                      padding: const EdgeInsets.only(bottom: AppSpacing.xs),
                      child: Row(
                        children: [
                          Expanded(
                            child: TextFormField(
                              key: ValueKey('${questions[i].id}-opt-$j'),
                              initialValue: questions[i].options[j],
                              decoration: InputDecoration(
                                hintText: '${l.optionLabel} ${j + 1}',
                                isDense: true,
                              ),
                              onChanged: (v) {
                                final opts = [...questions[i].options];
                                opts[j] = v;
                                _set(i, questions[i].copyWith(options: opts));
                              },
                            ),
                          ),
                          IconButton(
                            tooltip: l.remove,
                            icon: const Icon(Icons.close_rounded, size: 16),
                            visualDensity: VisualDensity.compact,
                            onPressed: () {
                              final opts = [...questions[i].options]
                                ..removeAt(j);
                              _set(i, questions[i].copyWith(options: opts));
                            },
                          ),
                        ],
                      ),
                    ),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      onPressed: () => _set(
                        i,
                        questions[i].copyWith(
                          options: [...questions[i].options, ''],
                        ),
                      ),
                      icon: const Icon(Icons.add_rounded, size: 16),
                      label: Text(l.addOption),
                    ),
                  ),
                ],
              ],
            ),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: _add,
            icon: const Icon(Icons.add_rounded, size: 18),
            label: Text(l.addQuestion),
            style: OutlinedButton.styleFrom(shape: const StadiumBorder()),
          ),
        ),
      ],
    );
  }
}

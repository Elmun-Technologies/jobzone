import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/enums/enums.dart';
import '../../../jobs/domain/job_language.dart';
import 'job_form_widgets.dart';
import 'job_post_fields.dart';

class JobRequirementsSection extends StatelessWidget {
  const JobRequirementsSection({
    super.key,
    required this.fields,
    required this.onEdit,
  });
  final JobPostFields fields;
  final ValueChanged<VoidCallback> onEdit;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return JobFormSection(
      title: l.candidateRequirementsSection,
      why: l.postWhyRequirements,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: JzTextField(
                label: l.fieldAgeMin,
                controller: fields.ageMin,
                keyboardType: TextInputType.number,
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: JzTextField(
                label: l.fieldAgeMax,
                controller: fields.ageMax,
                keyboardType: TextInputType.number,
              ),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        Text(l.fieldPreferredGender, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          children: [
            for (final g in ['any', 'male', 'female'])
              ChoiceChip(
                label: Text(switch (g) {
                  'male' => l.preferGenderMale,
                  'female' => l.preferGenderFemale,
                  _ => l.preferGenderAny,
                }),
                selected: fields.preferredGender == g,
                onSelected: (_) => onEdit(() => fields.preferredGender = g),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        Text(l.fieldStartAvailability, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final s in ['immediate', 'one_week', 'two_weeks', 'one_month'])
              ChoiceChip(
                label: Text(switch (s) {
                  'one_week' => l.startOneWeek,
                  'two_weeks' => l.startTwoWeeks,
                  'one_month' => l.startOneMonth,
                  _ => l.startImmediate,
                }),
                selected: fields.startAvailability == s,
                onSelected: (v) =>
                    onEdit(() => fields.startAvailability = v ? s : null),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        Text(l.fieldEducationRequired, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          runSpacing: AppSpacing.sm,
          children: [
            for (final e in [
              'none',
              'secondary',
              'specialized_secondary',
              'higher',
            ])
              ChoiceChip(
                label: Text(switch (e) {
                  'secondary' => l.eduSecondary,
                  'specialized_secondary' => l.eduSpecializedSecondary,
                  'higher' => l.eduHigher,
                  _ => l.eduNone,
                }),
                selected: fields.educationRequired == e,
                onSelected: (_) => onEdit(() => fields.educationRequired = e),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        Text(l.driverLicenseLabel, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          children: [
            for (final c in kDriverLicenseCategories)
              FilterChip(
                label: Text(c),
                selected: fields.licenses.contains(c),
                onSelected: (v) => onEdit(
                  () => v ? fields.licenses.add(c) : fields.licenses.remove(c),
                ),
              ),
          ],
        ),
        const SizedBox(height: AppSpacing.md),
        _LanguagesEditor(
          languages: fields.languages,
          onChanged: (v) => onEdit(() => fields.languages = v),
        ),
      ],
    );
  }
}

/// Repeatable editor for required languages (language + CEFR level). Language
/// names are shown as autonyms (no l10n); levels are A1–C2 plus "native".
class _LanguagesEditor extends StatelessWidget {
  const _LanguagesEditor({required this.languages, required this.onChanged});

  final List<JobLanguage> languages;
  final ValueChanged<List<JobLanguage>> onChanged;

  static const _options = {
    'uz': 'Oʻzbekcha',
    'ru': 'Русский',
    'en': 'English',
    'kk': 'Қазақша',
    'tr': 'Türkçe',
    'ar': 'العربية',
    'ko': '한국어',
    'zh': '中文',
    'de': 'Deutsch',
  };
  static const _levels = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'native'];

  void _set(int i, JobLanguage v) => onChanged([...languages]..[i] = v);
  void _removeAt(int i) => onChanged([...languages]..removeAt(i));
  void _add() =>
      onChanged([...languages, const JobLanguage(code: 'en', level: 'a1')]);

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(l.languagesLabel, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        for (var i = 0; i < languages.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Row(
              children: [
                Expanded(
                  flex: 3,
                  child: DropdownButtonFormField<String>(
                    initialValue: _options.containsKey(languages[i].code)
                        ? languages[i].code
                        : null,
                    isDense: true,
                    isExpanded: true,
                    hint: Text(l.selectLanguage),
                    items: [
                      for (final e in _options.entries)
                        DropdownMenuItem(value: e.key, child: Text(e.value)),
                    ],
                    onChanged: (v) =>
                        _set(i, languages[i].copyWith(code: v ?? 'en')),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  flex: 2,
                  child: DropdownButtonFormField<String>(
                    initialValue: _levels.contains(languages[i].level)
                        ? languages[i].level
                        : null,
                    isDense: true,
                    isExpanded: true,
                    items: [
                      for (final lvl in _levels)
                        DropdownMenuItem(
                          value: lvl,
                          child: Text(
                            lvl == 'native' ? l.cefrNative : lvl.toUpperCase(),
                          ),
                        ),
                    ],
                    onChanged: (v) =>
                        _set(i, languages[i].copyWith(level: v ?? 'a1')),
                  ),
                ),
                IconButton(
                  tooltip: l.remove,
                  icon: const Icon(Icons.close_rounded),
                  onPressed: () => _removeAt(i),
                ),
              ],
            ),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: _add,
            icon: const Icon(Icons.add_rounded, size: 18),
            label: Text(l.addLanguage),
            style: OutlinedButton.styleFrom(shape: const StadiumBorder()),
          ),
        ),
      ],
    );
  }
}

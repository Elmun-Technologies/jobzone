import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../jobs/domain/job_language.dart';
import '../../../jobs/presentation/util/job_labels.dart';
import '../../../monetization/domain/promotion.dart' show formatUzs;
import '../../domain/resume_draft.dart';

/// The résumé on Yolla's own sheet (twin of the web's `resume-sheet.tsx`): an
/// ink head with the wanted work, then what the person can do. White in both
/// themes, like paper.
class ResumeSheet extends StatelessWidget {
  const ResumeSheet({super.key, required this.draft});

  final ResumeDraft draft;

  static const _ink = JzColors.brandInk;
  static const _grey = Color(0xFF54544F);

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final d = draft;
    final pay = d.pay;
    final title = d.fullName.isNotEmpty
        ? d.fullName
        : d.positions.firstOrNull ?? l.sectionResume;

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: context.colors.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            color: _ink,
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: context.text.headlineSmall?.copyWith(
                    color: Colors.white,
                  ),
                ),
                if (d.positions.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Wrap(
                    spacing: AppSpacing.xs,
                    runSpacing: AppSpacing.xs,
                    children: [
                      for (final p in d.positions)
                        _Chip(p, color: JzColors.light.accent, bold: true),
                    ],
                  ),
                ],
                if (pay != null) ...[
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    '${l.desiredPay}: '
                    '${d.currency == 'USD' ? '$pay USD' : formatUzs(pay)}',
                    style: context.text.bodySmall?.copyWith(
                      color: const Color(0xFFD4D4D0),
                    ),
                  ),
                ],
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (d.summary.isNotEmpty)
                  _Part(
                    title: l.sectionAbout,
                    child: Text(d.summary, style: _body(context)),
                  ),
                if (d.skills.isNotEmpty)
                  _Part(
                    title: l.sectionSkills,
                    child: Wrap(
                      spacing: AppSpacing.xs,
                      runSpacing: AppSpacing.xs,
                      children: [for (final s in d.skills) _Chip(s)],
                    ),
                  ),
                if (d.work.isNotEmpty)
                  _Part(
                    title: l.sectionExperience,
                    child: _Entries([
                      for (final e in d.work)
                        (
                          title: e.title,
                          meta: [
                            e.companyName,
                            _period(
                              _when(e.startYear, e.startMonth),
                              e.current
                                  ? l.present
                                  : _when(e.endYear, e.endMonth),
                            ),
                          ],
                          text: e.description,
                        ),
                    ]),
                  ),
                if (d.schools.isNotEmpty)
                  _Part(
                    title: l.sectionEducation,
                    child: _Entries([
                      for (final e in d.schools)
                        (
                          title: e.institution,
                          meta: [
                            e.degree,
                            e.field,
                            _period(
                              _when(e.startYear),
                              e.current ? l.present : _when(e.endYear),
                            ),
                          ],
                          text: '',
                        ),
                    ]),
                  ),
                if (d.certificates.isNotEmpty)
                  _Part(
                    title: l.sectionCertifications,
                    child: _Entries([
                      for (final c in d.certificates)
                        (
                          title: c.name,
                          meta: [c.organization, _when(c.issuedYear)],
                          text: '',
                        ),
                    ]),
                  ),
                if (d.languages.isNotEmpty)
                  _Part(
                    title: l.languagesLabel,
                    child: Wrap(
                      spacing: AppSpacing.xs,
                      runSpacing: AppSpacing.xs,
                      children: [
                        for (final e in d.languages.entries)
                          _Chip(
                            jobLanguageLabel(
                              context,
                              JobLanguage(
                                code: e.key,
                                level: e.value.replaceAll('_', '–'),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  static TextStyle? _body(BuildContext context) =>
      context.text.bodyMedium?.copyWith(color: _ink, height: 1.45);

  /// "03.2021"; the first month may only mean "that year", so it is left out.
  static String _when(int? year, [int? month]) => year == null
      ? ''
      : month == null || month == 1
      ? '$year'
      : '${month.toString().padLeft(2, '0')}.$year';

  static String _period(String from, String to) =>
      [from, to].where((s) => s.isNotEmpty).join(' – ');
}

class _Part extends StatelessWidget {
  const _Part({required this.title, required this.child});
  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.lg),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: context.text.labelLarge?.copyWith(color: ResumeSheet._grey),
        ),
        const SizedBox(height: AppSpacing.sm),
        child,
      ],
    ),
  );
}

typedef _Entry = ({String title, List<String> meta, String text});

class _Entries extends StatelessWidget {
  const _Entries(this.entries);
  final List<_Entry> entries;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      for (final e in entries)
        Padding(
          padding: const EdgeInsets.only(bottom: AppSpacing.md),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                e.title,
                style: context.text.titleSmall?.copyWith(
                  color: ResumeSheet._ink,
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (e.meta.any((m) => m.isNotEmpty))
                Text(
                  e.meta.where((m) => m.isNotEmpty).join(' · '),
                  style: context.text.bodySmall?.copyWith(
                    color: ResumeSheet._grey,
                  ),
                ),
              if (e.text.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.xs),
                Text(e.text, style: ResumeSheet._body(context)),
              ],
            ],
          ),
        ),
    ],
  );
}

class _Chip extends StatelessWidget {
  const _Chip(
    this.label, {
    this.color = const Color(0xFFF1F1EC),
    this.bold = false,
  });
  final String label;
  final Color color;
  final bool bold;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(
      horizontal: AppSpacing.sm,
      vertical: AppSpacing.xs,
    ),
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(AppRadius.sm),
    ),
    child: Text(
      label,
      style: context.text.bodySmall?.copyWith(
        color: ResumeSheet._ink,
        fontWeight: bold ? FontWeight.w700 : null,
      ),
    ),
  );
}

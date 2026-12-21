import 'package:flutter/material.dart';

import '../../../../core/utils/markdown_edit.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import 'job_form_widgets.dart';
import 'job_post_fields.dart';

class JobDescriptionSection extends StatelessWidget {
  const JobDescriptionSection({
    super.key,
    required this.fields,
    required this.generating,
    required this.generate,
  });
  final JobPostFields fields;
  final bool generating;
  final VoidCallback generate;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return JobFormSection(
      title: l.sectionAboutJob,
      why: l.postWhyAbout,
      children: [
        JzTextField(label: l.fieldSkills, controller: fields.skills),
        const SizedBox(height: AppSpacing.md),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: generating ? null : generate,
            icon: generating
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.auto_awesome_rounded, size: 18),
            label: Text(l.aiGenerate),
            style: OutlinedButton.styleFrom(shape: const StadiumBorder()),
          ),
        ),
        const SizedBox(height: AppSpacing.sm),
        Container(
          padding: const EdgeInsets.all(AppSpacing.md),
          decoration: BoxDecoration(
            color: context.colors.chipBackground,
            borderRadius: BorderRadius.circular(AppRadius.md),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.info_outline_rounded,
                size: 18,
                color: context.colors.textSecondary,
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  l.discriminationHint,
                  style: context.text.bodySmall?.copyWith(
                    color: context.colors.textSecondary,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        _MarkdownToolbar(controller: fields.description),
        JzTextField(
          label: l.fieldDescription,
          controller: fields.description,
          maxLines: 4,
          minLines: 3,
        ),
        const SizedBox(height: AppSpacing.md),
        JzTextField(
          label: l.fieldResponsibilities,
          controller: fields.responsibilities,
          maxLines: 4,
          minLines: 3,
        ),
        const SizedBox(height: AppSpacing.md),
        JzTextField(
          label: l.fieldRequirements,
          controller: fields.requirements,
          maxLines: 4,
          minLines: 3,
        ),
        const SizedBox(height: AppSpacing.md),
        JzTextField(
          label: l.fieldBenefits,
          controller: fields.benefits,
          maxLines: 4,
          minLines: 3,
        ),
      ],
    );
  }
}

/// Minimal markdown formatting toolbar for the description field. Inserts
/// markdown into [controller] at the selection; the seeker job-details renders
/// it formatted (see job_details_page `MarkdownBody`).
class _MarkdownToolbar extends StatelessWidget {
  const _MarkdownToolbar({required this.controller});

  final TextEditingController controller;

  void _apply(MarkdownEdit Function(String, TextSelection) op) {
    final v = controller.value;
    final r = op(v.text, v.selection);
    controller.value = TextEditingValue(text: r.text, selection: r.selection);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final color = context.colors.textSecondary;
    Widget btn(
      IconData icon,
      String label,
      MarkdownEdit Function(String, TextSelection) op,
    ) => IconButton(
      tooltip: label,
      icon: Icon(icon, size: 20),
      color: color,
      visualDensity: VisualDensity.compact,
      onPressed: () => _apply(op),
    );
    return Align(
      alignment: Alignment.centerLeft,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          btn(
            Icons.format_bold_rounded,
            l.mdBold,
            (t, s) => mdWrap(t, s, '**'),
          ),
          btn(
            Icons.format_italic_rounded,
            l.mdItalic,
            (t, s) => mdWrap(t, s, '*'),
          ),
          btn(
            Icons.format_list_bulleted_rounded,
            l.mdBulletList,
            (t, s) => mdLinePrefix(t, s, '- '),
          ),
          btn(
            Icons.format_list_numbered_rounded,
            l.mdNumberList,
            (t, s) => mdLinePrefix(t, s, '1. '),
          ),
        ],
      ),
    );
  }
}

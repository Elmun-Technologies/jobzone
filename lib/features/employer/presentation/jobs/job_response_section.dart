import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import 'job_form_widgets.dart';
import 'job_post_fields.dart';
import 'job_screening_editor.dart';

class JobScreeningSection extends StatelessWidget {
  const JobScreeningSection({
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
      title: l.screeningSection,
      why: l.postWhyScreening,
      children: [
        JobScreeningEditor(
          questions: fields.questions,
          onChanged: (q) => onEdit(() => fields.questions = q),
        ),
      ],
    );
  }
}

class JobResponseSection extends StatelessWidget {
  const JobResponseSection({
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
      title: l.responseSettingsSection,
      why: l.postWhyResponses,
      children: [
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.fieldRequireCoverLetter),
          value: fields.requireCoverLetter,
          onChanged: (v) => onEdit(() => fields.requireCoverLetter = v),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.fieldAllowIncompleteResume),
          subtitle: Text(l.fieldAllowIncompleteResumeHint),
          value: fields.allowIncompleteResume,
          onChanged: (v) => onEdit(() => fields.allowIncompleteResume = v),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.fieldShowPhone),
          value: fields.showPhone,
          onChanged: (v) => onEdit(() => fields.showPhone = v),
        ),
        if (fields.showPhone) ...[
          JzTextField(
            label: l.fieldContactPhone,
            controller: fields.contactPhone,
            keyboardType: TextInputType.phone,
          ),
        ],
      ],
    );
  }
}

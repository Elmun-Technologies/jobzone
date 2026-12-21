import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/enums/enums.dart';
import 'job_form_widgets.dart';
import 'job_post_fields.dart';

class JobEmploymentSection extends StatelessWidget {
  const JobEmploymentSection({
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
      title: l.sectionEmployment,
      why: l.postWhyEmployment,
      initiallyExpanded: true,
      children: [
        JobDropdown(
          label: l.fieldJobType,
          value: fields.type,
          items: {
            JobType.fullTime.wire: l.jobTypeFullTime,
            JobType.partTime.wire: l.jobTypePartTime,
            JobType.contract.wire: l.jobTypeContract,
            JobType.internship.wire: l.jobTypeInternship,
            JobType.temporary.wire: l.jobTypeTemporary,
            JobType.rotational.wire: l.jobTypeRotational,
          },
          onChanged: (v) => onEdit(() => fields.type = v),
        ),
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          label: l.fieldExperience,
          value: fields.level,
          items: {
            ExperienceLevel.entry.wire: l.expEntry,
            ExperienceLevel.mid.wire: l.expMid,
            ExperienceLevel.senior.wire: l.expSenior,
            ExperienceLevel.lead.wire: l.expLead,
          },
          onChanged: (v) => onEdit(() => fields.level = v),
        ),
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          label: l.fieldWorkingModel,
          value: fields.model,
          items: {
            WorkingModel.onsite.wire: l.wmOnsite,
            WorkingModel.remote.wire: l.wmRemote,
            WorkingModel.hybrid.wire: l.wmHybrid,
          },
          onChanged: (v) => onEdit(() => fields.model = v),
        ),
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          label: l.fieldFormalization,
          value: fields.formalization,
          items: {
            Formalization.employmentContract.wire: l.formEmploymentContract,
            Formalization.gph.wire: l.formGph,
            Formalization.selfEmployed.wire: l.formSelfEmployed,
            Formalization.none.wire: l.formNone,
          },
          onChanged: (v) => onEdit(() => fields.formalization = v),
        ),
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          label: l.fieldSchedulePattern,
          value: fields.schedule,
          items: {
            SchedulePattern.fiveTwo.wire: '5/2',
            SchedulePattern.sixOne.wire: '6/1',
            SchedulePattern.fourFour.wire: '4/4',
            SchedulePattern.twoTwo.wire: '2/2',
            SchedulePattern.custom.wire: l.schedCustom,
          },
          onChanged: (v) => onEdit(() => fields.schedule = v),
        ),
        const SizedBox(height: AppSpacing.md),
        JzTextField(label: l.fieldWorkHours, controller: fields.workHours),
        const SizedBox(height: AppSpacing.md),
        JzTextField(
          label: l.fieldHoursPerDay,
          controller: fields.hours,
          keyboardType: TextInputType.number,
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.fieldNightShift),
          value: fields.nightShift,
          onChanged: (v) => onEdit(() => fields.nightShift = v),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.fieldWomenFriendly),
          subtitle: Text(l.fieldWomenFriendlyHint),
          value: fields.womenFriendly,
          onChanged: (v) => onEdit(() => fields.womenFriendly = v),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.fieldDisabilityFriendly),
          subtitle: Text(l.fieldDisabilityFriendlyHint),
          value: fields.disabilityFriendly,
          onChanged: (v) => onEdit(() => fields.disabilityFriendly = v),
        ),
      ],
    );
  }
}

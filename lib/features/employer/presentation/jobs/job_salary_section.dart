import '../../../hiring/clock.dart';
import 'package:flutter/material.dart';

import '../../../../core/utils/validators.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import 'job_form_widgets.dart';
import 'job_post_fields.dart';

class JobSalarySection extends StatelessWidget {
  const JobSalarySection({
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
      title: l.sectionSalary,
      why: l.postWhySalary,
      children: [
        JobDropdown(
          label: l.fieldSalaryDisplay,
          value: fields.salaryDisplay,
          items: {
            'exact': l.salaryDisplayExact,
            'negotiable': l.salaryDisplayNegotiable,
            'hidden': l.salaryDisplayHidden,
          },
          onChanged: (v) => onEdit(() => fields.salaryDisplay = v ?? 'exact'),
        ),
        if (fields.salaryDisplay == 'exact') ...[
          const SizedBox(height: AppSpacing.md),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: JzTextField(
                  label: l.fieldSalaryMin,
                  controller: fields.min,
                  keyboardType: TextInputType.number,
                  validator: (v) {
                    return JobPostFields.parseSalary(v) == null
                        ? l.valSalaryRequired
                        : null;
                  },
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: JzTextField(
                  label: l.fieldSalaryMax,
                  controller: fields.max,
                  keyboardType: TextInputType.number,
                  validator: (v) {
                    if (!Validators.isNotBlank(v)) return null;
                    return JobPostFields.parseSalary(v) == null
                        ? l.valSalaryRequired
                        : null;
                  },
                ),
              ),
            ],
          ),
        ],
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          label: l.currencyLabel,
          value: fields.currency,
          items: {'UZS': l.currencyUzs, 'USD': l.currencyUsd},
          onChanged: (v) => onEdit(() => fields.currency = v ?? 'UZS'),
        ),
        const SizedBox(height: AppSpacing.md),
        Text(l.payBasisLabel, style: context.text.labelLarge),
        const SizedBox(height: AppSpacing.sm),
        SegmentedButton<bool>(
          segments: [
            ButtonSegment(value: true, label: Text(l.salaryGross)),
            ButtonSegment(value: false, label: Text(l.salaryNet)),
          ],
          selected: {fields.salaryGross},
          showSelectedIcon: false,
          onSelectionChanged: (s) => onEdit(() => fields.salaryGross = s.first),
        ),
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          label: l.payTypeLabel,
          value: fields.payType,
          items: {
            'month': l.payMonth,
            'hour': l.payHour,
            'day': l.payDay,
            'week': l.payWeek,
            'shift': l.payShift,
            'task': l.payTask,
          },
          onChanged: (v) => onEdit(() => fields.payType = v),
        ),
        if (fields.salaryDisplay == 'exact') ...[
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(l.journeyBreakdown),
            value: fields.guaranteed,
            onChanged: fields.timed
                ? null
                : (v) => onEdit(() => fields.guaranteed = v == true),
          ),
          if (fields.payType == 'day')
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Yolla Smena'),
              subtitle: Text(l.journeyShift),
              value: fields.shift,
              onChanged: (v) => onEdit(() {
                fields.shift = v;
                if (v) fields.guaranteed = true;
              }),
            ),
          if (fields.timed) ...[
            Text(l.journeyShiftNote),
            ClockField(
              l.journeyStart,
              fields.start,
              (t) => onEdit(() => fields.start = t),
            ),
            ClockField(
              l.journeyEnd,
              fields.end,
              (t) => onEdit(() => fields.end = t),
            ),
            ClockField(
              l.journeyPayment,
              fields.payAt,
              (t) => onEdit(() => fields.payAt = t),
            ),
            TextFormField(
              initialValue: fields.places?.toString(),
              keyboardType: TextInputType.number,
              decoration: InputDecoration(labelText: l.journeyPlacesInput),
              onChanged: (v) => fields.places = int.tryParse(v),
            ),
          ],
        ],
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          label: l.payoutFreqLabel,
          value: fields.payoutFreq,
          items: {
            'monthly': l.payoutMonthly,
            'biweekly': l.payoutBiweekly,
            'weekly': l.payoutWeekly,
            'daily': l.payoutDaily,
          },
          onChanged: (v) => onEdit(() => fields.payoutFreq = v),
        ),
      ],
    );
  }
}

import 'package:flutter/material.dart';

import '../../../../core/utils/uzbekistan_regions.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import 'job_form_widgets.dart';
import 'job_post_fields.dart';

class JobLocationSection extends StatelessWidget {
  const JobLocationSection({
    super.key,
    required this.fields,
    required this.onEdit,
    required this.pickLocation,
  });
  final JobPostFields fields;
  final ValueChanged<VoidCallback> onEdit;
  final VoidCallback pickLocation;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return JobFormSection(
      title: l.sectionLocation,
      why: l.postWhyLocation,
      children: [
        JobDropdown(
          key: ValueKey('region-${fields.region}'),
          label: l.fieldRegion,
          value: uzbekistanRegions.containsKey(fields.region)
              ? fields.region
              : null,
          items: {for (final r in uzbekistanRegions.keys) r: r},
          onChanged: (v) => onEdit(() {
            fields.region = v;
            fields.district = null;
          }),
        ),
        const SizedBox(height: AppSpacing.md),
        JobDropdown(
          key: ValueKey('district-${fields.region}-${fields.district}'),
          label: l.fieldDistrict,
          value:
              fields.region != null &&
                  districtsFor(fields.region).contains(fields.district)
              ? fields.district
              : null,
          items: {for (final d in districtsFor(fields.region)) d: d},
          onChanged: (v) => onEdit(() => fields.district = v),
        ),
        const SizedBox(height: AppSpacing.md),
        JzTextField(label: l.fieldCity, controller: fields.city),
        const SizedBox(height: AppSpacing.md),
        JzTextField(label: l.fieldWorkAddress, controller: fields.address),
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.map_outlined),
          title: Text(l.pickOnMap),
          subtitle: fields.lat != null && fields.lng != null
              ? Text(
                  '${fields.lat!.toStringAsFixed(5)}, '
                  '${fields.lng!.toStringAsFixed(5)}',
                )
              : null,
          trailing: const Icon(Icons.chevron_right_rounded),
          onTap: pickLocation,
        ),
      ],
    );
  }
}

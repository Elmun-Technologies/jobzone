import '../../../hiring/journeys.dart';
import 'package:flutter/material.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:intl/intl.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../employer/presentation/onboarding/company_claim_offer.dart';
import '../../../subscriptions/presentation/early_access_notice.dart';
import '../../domain/job.dart';
import '../../domain/job_source.dart';
import '../util/job_labels.dart';
import 'job_match_card.dart';
import 'job_source_actions.dart';

class JobAboutTab extends StatelessWidget {
  const JobAboutTab({super.key, required this.job, required this.preview});
  final bool preview;
  final Job job;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return ListView(
      padding: const EdgeInsets.all(AppSpacing.lg),
      children: [
        if (job.earlyAccessUntil case final until? when !job.isImported)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.lg),
            child: EarlyAccessNotice(until: until),
          ),
        if (!preview) JobInsights(job),
        if (!preview && job.skills.isNotEmpty) ...[
          JobMatchCard(job: job),
          const SizedBox(height: AppSpacing.lg),
        ],
        if (job.showPhoneOnListing && (job.contactPhone?.isNotEmpty ?? false))
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.lg),
            child: _ContactTile(phone: job.contactPhone!),
          ),
        if (job.isImported && !hasImportedContact(job))
          const Padding(
            padding: EdgeInsets.only(bottom: AppSpacing.lg),
            child: JobNoContactNote(),
          ),
        if (job.description != null && job.description!.isNotEmpty)
          _Section(
            title: l.aboutThisJob,
            child: MarkdownBody(
              data: job.description!,
              styleSheet: MarkdownStyleSheet.fromTheme(Theme.of(context))
                  .copyWith(
                    p: context.text.bodyMedium?.copyWith(
                      color: colors.textSecondary,
                      height: 1.5,
                    ),
                  ),
            ),
          ),
        if (job.responsibilities != null && job.responsibilities!.isNotEmpty)
          _Section(
            title: l.jobDescription,
            child: _Bullets(text: job.responsibilities!),
          ),
        if (job.requirements != null && job.requirements!.isNotEmpty)
          _Section(
            title: l.minimumQualification,
            child: _Bullets(text: job.requirements!),
          ),
        if (job.benefits != null && job.benefits!.isNotEmpty)
          _Section(
            title: l.perksAndBenefits,
            child: _Checks(text: job.benefits!),
          ),
        if (job.skills.isNotEmpty) _QualificationsCheck(skills: job.skills),
        if (job.driverLicenses.isNotEmpty)
          _Section(
            title: l.driverLicenseLabel,
            child: Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [for (final c in job.driverLicenses) _SkillChip(c)],
            ),
          ),
        if (job.languages.isNotEmpty)
          _Section(
            title: l.languagesLabel,
            child: Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                for (final lang in job.languages)
                  _SkillChip(jobLanguageLabel(context, lang)),
              ],
            ),
          ),
        _Section(
          title: l.jobSummary,
          child: Column(
            children: [
              if (job.salaryText != null)
                _SummaryRow(
                  label: l.payBasisLabel,
                  value: job.salaryGross ? l.salaryGross : l.salaryNet,
                ),
              if (job.addressText != null && job.addressText!.isNotEmpty)
                _SummaryRow(label: l.fieldWorkAddress, value: job.addressText!),
              if (formalizationLabel(context, job.formalization) != null)
                _SummaryRow(
                  label: l.fieldFormalization,
                  value: formalizationLabel(context, job.formalization)!,
                ),
              if (job.hoursPerDay != null)
                _SummaryRow(
                  label: l.fieldHoursPerDay,
                  value: '${job.hoursPerDay}',
                ),
              if (job.postedAt != null)
                _SummaryRow(
                  label: l.jobPostedOn,
                  value: DateFormat.yMMMMd().format(job.postedAt!),
                ),
            ],
          ),
        ),
        if (!preview && job.isImported)
          CompanyClaimOffer(companyId: job.companyId, onVacancy: true),
      ],
    );
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.child});
  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: context.text.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          child,
        ],
      ),
    );
  }
}

class _Bullets extends StatelessWidget {
  const _Bullets({required this.text});
  final String text;

  List<String> get _items {
    final parts = text.contains('\n')
        ? text.split('\n')
        : text.split(RegExp(r'(?<=\.)\s+'));
    return parts.map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final item in _items)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsets.only(top: 7, right: AppSpacing.sm),
                  child: Container(
                    width: 5,
                    height: 5,
                    decoration: BoxDecoration(
                      color: colors.textSecondary,
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
                Expanded(
                  child: Text(
                    item,
                    style: context.text.bodyMedium?.copyWith(
                      color: colors.textSecondary,
                      height: 1.4,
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

class _Checks extends StatelessWidget {
  const _Checks({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final items =
        (text.contains('\n')
                ? text.split('\n')
                : text.split(RegExp(r'(?<=\.)\s+')))
            .map((e) => e.trim().replaceAll(RegExp(r'\.$'), ''))
            .where((e) => e.isNotEmpty)
            .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final item in items)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: Row(
              children: [
                Icon(
                  Icons.check_circle_rounded,
                  size: 20,
                  color: colors.primary,
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(child: Text(item, style: context.text.bodyMedium)),
              ],
            ),
          ),
      ],
    );
  }
}

/// Interactive "do you have these skills?" self-check (Glassdoor-style). Shows
/// the job's required skills as toggle rows so a seeker can gauge their fit
/// before applying; the count + bar update live. Purely local — nothing is
/// stored or sent.
class _QualificationsCheck extends StatefulWidget {
  const _QualificationsCheck({required this.skills});
  final List<String> skills;

  @override
  State<_QualificationsCheck> createState() => _QualificationsCheckState();
}

class _QualificationsCheckState extends State<_QualificationsCheck> {
  final _have = <String>{};

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final total = widget.skills.length;
    final have = _have.length;
    return _Section(
      title: l.qualificationsTitle,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            l.qualificationsHint,
            style: context.text.bodySmall?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          for (final s in widget.skills)
            InkWell(
              onTap: () => setState(
                () => _have.contains(s) ? _have.remove(s) : _have.add(s),
              ),
              borderRadius: BorderRadius.circular(AppRadius.sm),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  children: [
                    Icon(
                      _have.contains(s)
                          ? Icons.check_circle_rounded
                          : Icons.radio_button_unchecked_rounded,
                      color: _have.contains(s)
                          ? colors.success
                          : colors.textSecondary,
                      size: 22,
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(child: Text(s, style: context.text.bodyMedium)),
                  ],
                ),
              ),
            ),
          const SizedBox(height: AppSpacing.md),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: total == 0 ? 0 : have / total,
              minHeight: 6,
              backgroundColor: colors.surfaceVariant,
              valueColor: AlwaysStoppedAnimation(colors.success),
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            '$have / $total ${l.qualificationsMatch}',
            style: context.text.labelMedium?.copyWith(
              color: colors.textSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _SkillChip extends StatelessWidget {
  const _SkillChip(this.label);
  final String label;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Text(label, style: context.text.labelMedium),
    );
  }
}

/// Employer contact phone shown on the listing (when the employer opted in).
/// The employer's phone; a tap calls it.
class _ContactTile extends StatelessWidget {
  const _ContactTile({required this.phone});
  final String phone;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final tel = phoneContactUri(phone);
    final radius = BorderRadius.circular(AppRadius.md);
    return Material(
      color: colors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: radius,
        side: BorderSide(color: colors.cardBorder),
      ),
      child: InkWell(
        borderRadius: radius,
        onTap: tel == null ? null : () => openEmployerContact(context, tel),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Row(
            children: [
              Icon(Icons.phone_rounded, color: colors.primary),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      context.l10n.fieldContactPhone,
                      style: context.text.labelSmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                    Text(
                      phone,
                      style: context.text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: context.text.bodyMedium?.copyWith(
              color: colors.textSecondary,
            ),
          ),
          const SizedBox(width: AppSpacing.lg),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: context.text.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

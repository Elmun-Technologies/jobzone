import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show PostgrestException;

import '../../../../app/router/routes.dart';
import '../../../../core/utils/validators.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/enums/enums.dart';
import '../../../../shared/providers/app_flags.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../auth/application/role_controller.dart';
import '../../../auth/application/session_flags.dart';
import '../../data/company_admin_repository.dart';
import '../../data/company_claims.dart';
import 'company_claim_page.dart';
import 'company_matches.dart';

/// Employer onboarding: create the company. Finishing it persists the company
/// (via [CompanyAdminRepository]), marks the profile complete and enters the
/// employer shell — the employer's equivalent of the seeker preference chain.
///
/// A job seeker reaches it too, from Profile → "Become an employer": for them
/// the page says the account will turn into an employer account, and only a
/// created company flips the role (backing out leaves them a seeker).
class CreateCompanyPage extends ConsumerStatefulWidget {
  const CreateCompanyPage({super.key, this.claimCompanyId});
  final String? claimCompanyId;

  @override
  ConsumerState<CreateCompanyPage> createState() => _CreateCompanyPageState();
}

class _CreateCompanyPageState extends ConsumerState<CreateCompanyPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _industry = TextEditingController();
  final _about = TextEditingController();
  final _website = TextEditingController();
  final _hq = TextEditingController();
  String? _size;
  bool _saving = false;

  late String? _target = widget.claimCompanyId;
  String? _dismissed;
  Timer? _debounce;
  List<ClaimCompany> _matches = const [];
  bool _lookupFailed = false;
  int _searchId = 0;

  void _search(String value) {
    final ticket = ++_searchId;
    _debounce?.cancel();
    setState(() {
      _matches = const [];
      _lookupFailed = false;
    });
    if (value.trim().isEmpty) return;
    _debounce = Timer(const Duration(milliseconds: 350), () async {
      try {
        final results = await ref
            .read(companyClaimsProvider)
            .find(name: value.trim());
        if (mounted && ticket == _searchId) setState(() => _matches = results);
      } catch (_) {
        if (mounted && ticket == _searchId) {
          setState(() => _lookupFailed = true);
        }
      }
    });
  }

  void _select(String id) {
    if (!_saving) setState(() => _target = id);
  }

  Future<void> _sent() async {
    setState(() => _target = null);
    ref.invalidate(latestCompanyClaimProvider);
    // A new employer can reopen the status from the dashboard. Seekers
    // keep their account unchanged while the manager reviews their proof.
    final flags = ref.read(appFlagsProvider);
    if (flags.role == UserRole.employer && !flags.profileComplete) {
      await completeProfileSetup(ref);
    }
  }

  static const _sizes = ['1–10', '11–50', '51–200', '201–500', '500+'];

  @override
  void dispose() {
    _debounce?.cancel();
    _name.dispose();
    _industry.dispose();
    _about.dispose();
    _website.dispose();
    _hq.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    if (_saving || !_formKey.currentState!.validate()) return;
    final name = _name.text.trim();
    _debounce?.cancel();
    _searchId++;
    setState(() => _saving = true);
    try {
      // The user can tap Continue before the debounce fires. Resolve the
      // submitted name now, and let the database guard concurrent imports.
      final matches = await ref.read(companyClaimsProvider).find(name: name);
      if (!mounted) return;
      final exact = matches.where((c) => c.exact).toList();
      if (exact.isNotEmpty) {
        setState(() {
          _matches = matches;
          _saving = false;
        });
        final selected = await showDialog<String>(
          context: context,
          builder: (c) => AlertDialog(
            title: Text(
              exact.any((m) => m.claimable)
                  ? c.l10n.claimRequired
                  : c.l10n.claimTaken,
            ),
            content: SingleChildScrollView(
              child: CompanyMatches(
                matches: exact,
                onSelect: (id) => Navigator.pop(c, id),
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(c),
                child: Text(c.l10n.cancel),
              ),
            ],
          ),
        );
        if (mounted && selected != null) setState(() => _target = selected);
        return;
      }
      await ref
          .read(companyAdminRepositoryProvider)
          .createCompany(
            name: name,
            industry: _industry.text.trim(),
            size: _size,
            about: _about.text.trim(),
            website: _website.text.trim(),
            headquarters: _hq.text.trim(),
          );
      // A seeker becomes an employer once they own a company (as on the web).
      if (ref.read(appFlagsProvider).role != UserRole.employer) {
        await becomeEmployer(ref);
      }
      // Local flag + profiles.onboarding_complete, so the next sign-in on any
      // device skips the setup chain.
      await completeProfileSetup(ref);
      ref.invalidate(myCompanyProvider);
      if (mounted) context.go(Routes.employerDashboard);
    } catch (e) {
      if (!mounted) return;
      if (e is PostgrestException &&
          const {
            'claim_pending',
            'company_claim_required',
            'company_already_owned',
            'already_employer',
          }.contains(e.message)) {
        showErrorSnack(context, claimError(context, e));
        if (e.message == 'claim_pending') {
          ref.invalidate(latestCompanyClaimProvider);
        } else {
          _search(name);
        }
      } else {
        showErrorSnack(context, localizedError(context, e));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final latest = ref.watch(latestCompanyClaimProvider);
    if (latest.isLoading) {
      return const Scaffold(body: SafeArea(child: JzLoader()));
    }
    if (latest.hasError) {
      return Scaffold(
        appBar: AppBar(title: Text(l.claimVerify)),
        body: JzErrorState(
          message: l.errUnknown,
          onRetry: () => ref.invalidate(latestCompanyClaimProvider),
        ),
      );
    }
    final claim = latest.value;
    if (claim != null &&
        claim.status != ClaimStatus.cancelled &&
        (claim.status == ClaimStatus.pending ||
            claim.status == ClaimStatus.approved ||
            (_dismissed != claim.id &&
                (_target == null || _target == claim.companyId)))) {
      return ClaimStatusPage(
        claim: claim,
        onRetry: () => setState(() {
          _dismissed = claim.id;
          _target = claim.companyId;
        }),
        onAnother: () => setState(() {
          _dismissed = claim.id;
          _target = null;
        }),
      );
    }
    if (_target case final id?) {
      return CompanyClaimPage(
        key: ValueKey(id),
        companyId: id,
        onSent: _sent,
        onBack: () => setState(() => _target = null),
      );
    }
    final colors = context.colors;
    final switching = ref.watch(appFlagsProvider).role != UserRole.employer;
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: Form(
                key: _formKey,
                child: ListView(
                  padding: const EdgeInsets.all(AppSpacing.xl),
                  children: [
                    if (context.canPop())
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: JzCircleButton(
                          icon: Icons.arrow_back_rounded,
                          semanticLabel: MaterialLocalizations.of(
                            context,
                          ).backButtonTooltip,
                          onTap: () => context.pop(),
                        ),
                      ),
                    Center(
                      child: Container(
                        width: 72,
                        height: 72,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: colors.chipBackground,
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          Icons.business_center_outlined,
                          size: 34,
                          color: colors.primary,
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    Text(
                      l.createCompanyTitle,
                      textAlign: TextAlign.center,
                      style: context.text.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Text(
                      l.createCompanyBody,
                      textAlign: TextAlign.center,
                      style: context.text.bodyMedium?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                    if (switching) ...[
                      const SizedBox(height: AppSpacing.lg),
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: colors.accent.withValues(alpha: 0.10),
                          borderRadius: BorderRadius.circular(AppRadius.lg),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              Icons.info_outline_rounded,
                              size: 20,
                              color: colors.accent,
                            ),
                            const SizedBox(width: AppSpacing.sm),
                            Expanded(
                              child: Text(
                                l.becomeEmployerCompanyNote,
                                style: context.text.bodySmall,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.xl),
                    JzTextField(
                      label: l.companyNameLabel,
                      controller: _name,
                      onChanged: _search,
                      readOnly: _saving,
                      validator: (v) =>
                          Validators.isNotBlank(v) ? null : l.valRequired,
                    ),
                    CompanyMatches(matches: _matches, onSelect: _select),
                    if (_lookupFailed)
                      JzErrorState(
                        message: l.errUnknown,
                        onRetry: () => _search(_name.text),
                      ),
                    const SizedBox(height: AppSpacing.lg),
                    JzTextField(
                      label: l.companyIndustryLabel,
                      controller: _industry,
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          l.companySizeLabel,
                          style: context.text.labelLarge,
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        DropdownButtonFormField<String>(
                          initialValue: _size,
                          isExpanded: true,
                          hint: Text(l.selectOption),
                          items: [
                            for (final s in _sizes)
                              DropdownMenuItem(value: s, child: Text(s)),
                          ],
                          onChanged: (v) => setState(() => _size = v),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    JzTextField(
                      label: l.companyAboutLabel,
                      controller: _about,
                      maxLines: 4,
                      minLines: 3,
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    JzTextField(
                      label: l.websiteLabel,
                      controller: _website,
                      keyboardType: TextInputType.url,
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    JzTextField(label: l.companyHqLabel, controller: _hq),
                  ],
                ),
              ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.xl,
                  AppSpacing.sm,
                  AppSpacing.xl,
                  AppSpacing.lg,
                ),
                child: JzPrimaryButton(
                  label: l.continueLabel,
                  loading: _saving,
                  onPressed: _finish,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

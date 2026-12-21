import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show PostgrestException;

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/enums/enums.dart';
import '../../../../shared/providers/account_scope.dart';
import '../../../../shared/providers/app_flags.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../auth/application/session_flags.dart';
import '../../data/company_admin_repository.dart';
import '../../data/company_claims.dart';

String claimError(BuildContext context, Object error) {
  final l = context.l10n;
  if (error is! PostgrestException) return l.errUnknown;
  return switch (error.message) {
    'company_claim_required' => l.claimRequired,
    'company_already_owned' => l.claimTaken,
    'claim_pending' => l.claimPending,
    'already_employer' => l.claimAlreadyEmployer,
    'company_unavailable' || 'claim_not_pending' => l.claimUnavailable,
    'invalid_claim' => l.claimInvalid,
    _ => l.errUnknown,
  };
}

String claimLabel(BuildContext context, ClaimStatus status) {
  final l = context.l10n;
  return switch (status) {
    ClaimStatus.pending => l.claimPending,
    ClaimStatus.approved => l.claimApproved,
    ClaimStatus.rejected => l.claimRejected,
    ClaimStatus.superseded => l.claimTaken,
    ClaimStatus.cancelled => l.claimUnavailable,
  };
}

/// Shared by name matches and deep links. The selected company is re-read by
/// id before collecting proof, since a manager may have just assigned it.
class CompanyClaimPage extends ConsumerStatefulWidget {
  const CompanyClaimPage({
    super.key,
    required this.companyId,
    required this.onBack,
    required this.onSent,
  });

  final String companyId;
  final VoidCallback onBack;
  final VoidCallback onSent;

  @override
  ConsumerState<CompanyClaimPage> createState() => _CompanyClaimPageState();
}

class _CompanyClaimPageState extends ConsumerState<CompanyClaimPage> {
  final _form = GlobalKey<FormState>();
  final _position = TextEditingController();
  final _contact = TextEditingController();
  final _evidence = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _position.dispose();
    _contact.dispose();
    _evidence.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(companyClaimsProvider)
          .request(
            companyId: widget.companyId,
            position: _position.text.trim(),
            contact: _contact.text.trim(),
            evidence: _evidence.text.trim(),
          );
      if (!mounted) return;
      widget.onSent();
    } catch (e) {
      if (!mounted) return;
      // Do not forward free-form proof or backend details to debug logs.
      showErrorSnack(context, claimError(context, e));
      if (e is PostgrestException && e.message == 'claim_pending') {
        widget.onSent();
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String? Function(String?) _length(int min, int max, String error) => (value) {
    final length = (value ?? '').trim().runes.length;
    return length >= min && length <= max ? null : error;
  };

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final provider = claimCompanyByIdProvider(widget.companyId);
    final match = ref.watch(provider);
    return Scaffold(
      appBar: AppBar(
        leading: BackButton(onPressed: widget.onBack),
        title: Text(l.claimVerify),
      ),
      body: SafeArea(
        child: match.when(
          loading: () => const JzLoader(),
          error: (_, _) => JzErrorState(
            message: l.errUnknown,
            onRetry: () => ref.invalidate(provider),
          ),
          data: (company) => company == null
              ? JzEmptyState(
                  icon: Icons.business_outlined,
                  title: l.claimUnavailable,
                  action: TextButton(
                    onPressed: widget.onBack,
                    child: Text(l.claimAnother),
                  ),
                )
              : Form(
                  key: _form,
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(l.claimQuestion, style: context.text.titleMedium),
                        const SizedBox(height: AppSpacing.xs),
                        Text(company.name, style: context.text.headlineSmall),
                        if (company.headquarters case final address?)
                          Text(address),
                        if (company.website case final url?) Text(url),
                        const SizedBox(height: AppSpacing.md),
                        Text(l.claimIntro),
                        if (ref.watch(currentUserRoleProvider) !=
                            UserRole.employer) ...[
                          const SizedBox(height: AppSpacing.md),
                          Text(l.claimSwitch, style: context.text.bodySmall),
                        ],
                        const SizedBox(height: AppSpacing.lg),
                        JzTextField(
                          label: l.claimRole,
                          controller: _position,
                          validator: _length(2, 100, l.claimRoleLength),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        JzTextField(
                          label: l.claimContact,
                          controller: _contact,
                          validator: _length(5, 160, l.claimContactLength),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        JzTextField(
                          label: l.claimEvidence,
                          controller: _evidence,
                          minLines: 3,
                          maxLines: 6,
                          validator: _length(10, 1500, l.claimEvidenceLength),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        Text(l.claimPrivacy, style: context.text.bodySmall),
                        const SizedBox(height: AppSpacing.xl),
                        JzPrimaryButton(
                          label: l.claimSend,
                          loading: _busy,
                          onPressed: _submit,
                        ),
                      ],
                    ),
                  ),
                ),
        ),
      ),
    );
  }
}

class ClaimStatusPage extends ConsumerStatefulWidget {
  const ClaimStatusPage({
    super.key,
    required this.claim,
    required this.onAnother,
    required this.onRetry,
  });
  final CompanyClaim claim;
  final VoidCallback onAnother;
  final VoidCallback onRetry;

  @override
  ConsumerState<ClaimStatusPage> createState() => _ClaimStatusPageState();
}

class _ClaimStatusPageState extends ConsumerState<ClaimStatusPage> {
  bool _busy = false;

  Future<void> _open() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      // Approval is server-owned. Check current ownership before updating
      // local routing flags, including when switching from a seeker account.
      final owned = await ref.read(companyAdminRepositoryProvider).myCompany();
      if (!mounted) return;
      if (owned?.id != widget.claim.companyId) {
        showErrorSnack(context, context.l10n.claimUnavailable);
        return;
      }
      invalidateAccountScope(ref);
      await ref.read(appFlagsProvider.notifier).setRole(UserRole.employer);
      if (!mounted) return;
      await completeProfileSetup(ref);
      if (mounted) context.go(Routes.employerDashboard);
    } catch (_) {
      if (mounted) showErrorSnack(context, context.l10n.errUnknown);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancel() async {
    final l = context.l10n;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(l.claimCancelPrompt),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: Text(l.cancel),
          ),
          TextButton(
            onPressed: () => Navigator.pop(c, true),
            child: Text(l.claimCancel),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(companyClaimsProvider).cancel(widget.claim.id);
      if (mounted) ref.invalidate(latestCompanyClaimProvider);
    } catch (e) {
      if (mounted) {
        showErrorSnack(context, claimError(context, e));
        ref.invalidate(latestCompanyClaimProvider);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final claim = widget.claim;
    return Scaffold(
      appBar: AppBar(title: Text(l.claimVerify)),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.xl),
          children: [
            Text(claim.name, style: context.text.headlineSmall),
            const SizedBox(height: AppSpacing.md),
            Text(
              claimLabel(context, claim.status),
              style: context.text.titleMedium,
            ),
            const SizedBox(height: AppSpacing.lg),
            if (claim.status == ClaimStatus.pending) ...[
              Text(l.claimIntro),
              const SizedBox(height: AppSpacing.xl),
              JzPrimaryButton(
                label: l.claimCheck,
                onPressed: () => ref.invalidate(latestCompanyClaimProvider),
              ),
              TextButton(
                onPressed: _busy ? null : _cancel,
                child: Text(l.claimCancel),
              ),
            ] else if (claim.status == ClaimStatus.approved)
              JzPrimaryButton(
                label: l.claimOpen,
                onPressed: _open,
                loading: _busy,
              )
            else ...[
              if (claim.status == ClaimStatus.rejected) ...[
                if (claim.reason case final reason?) Text(reason),
                const SizedBox(height: AppSpacing.xl),
                JzPrimaryButton(label: l.claimRetry, onPressed: widget.onRetry),
              ],
              TextButton(
                onPressed: widget.onAnother,
                child: Text(l.claimAnother),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class CompanyClaimTile extends ConsumerWidget {
  const CompanyClaimTile({super.key, required this.claim});
  final CompanyClaim claim;

  @override
  Widget build(BuildContext context, WidgetRef ref) => JzGroupTile(
    icon: Icons.business_outlined,
    label: claim.name,
    subtitle: claimLabel(context, claim.status),
    onTap: () {
      ref.invalidate(latestCompanyClaimProvider);
      context.push(Routes.employerOnboard);
    },
  );
}

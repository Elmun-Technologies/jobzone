import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../core/config/env.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/enums/enums.dart';
import '../../application/role_controller.dart';
import '../../application/session_flags.dart';
import '../widgets/auth_header.dart';

/// Sits between Verify and Complete Profile during signup: the user picks
/// whether they're a job seeker or an employer. The choice is persisted to
/// [AppFlags] (read synchronously by the router) and to `profiles.role` when a
/// backend is configured.
class ChooseRolePage extends ConsumerStatefulWidget {
  const ChooseRolePage({super.key});

  @override
  ConsumerState<ChooseRolePage> createState() => _ChooseRolePageState();
}

class _ChooseRolePageState extends ConsumerState<ChooseRolePage> {
  // Most people come here for work; hiring is the second, quieter choice.
  UserRole _selected = UserRole.jobSeeker;
  bool _saving = false;

  // A returning account (Google/email/phone) lands here with blank local
  // flags; check the server profile first — if it already finished
  // onboarding, hydration flips the flags and the router bounces straight to
  // its shell instead of re-asking the role.
  bool _checking = Env.hasSupabase;

  @override
  void initState() {
    super.initState();
    if (_checking) _hydrate();
  }

  Future<void> _hydrate() async {
    await hydrateSessionFlags(ref);
    if (mounted) setState(() => _checking = false);
  }

  Future<void> _continue() async {
    setState(() => _saving = true);
    try {
      await applyRole(ref, _selected);
      if (mounted) context.push(Routes.completeProfile);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    if (_checking) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    return Scaffold(
      body: SafeArea(
        // Scroll when the content is taller than the viewport (small screens /
        // large font scale) so the Spacer layout can't overflow.
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: IntrinsicHeight(
                child: Padding(
                  padding: const EdgeInsets.all(AppSpacing.xl),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      AuthHeader(
                        title: l.roleChooseTitle,
                        subtitle: l.roleChooseSubtitle,
                      ),
                      const SizedBox(height: AppSpacing.xxl),
                      _RoleCard(
                        icon: Icons.work_outline_rounded,
                        title: l.roleSeekerTitle,
                        description: l.roleSeekerDesc,
                        selected: _selected == UserRole.jobSeeker,
                        onTap: () =>
                            setState(() => _selected = UserRole.jobSeeker),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      _RoleCard(
                        icon: Icons.business_center_outlined,
                        title: l.roleEmployerTitle,
                        description: l.roleEmployerDesc,
                        compact: true,
                        selected: _selected == UserRole.employer,
                        onTap: () =>
                            setState(() => _selected = UserRole.employer),
                      ),
                      const Spacer(),
                      JzPrimaryButton(
                        label: l.continueLabel,
                        loading: _saving,
                        onPressed: _continue,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RoleCard extends StatelessWidget {
  const _RoleCard({
    required this.icon,
    required this.title,
    required this.description,
    required this.selected,
    required this.onTap,
    this.compact = false,
  });

  final IconData icon;
  final String title;
  final String description;
  final bool selected;
  final VoidCallback onTap;

  /// The secondary choice: lower and lighter than the main one.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Material(
      color: compact ? Colors.transparent : colors.surface,
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        onTap: onTap,
        child: Container(
          padding: compact
              ? const EdgeInsets.symmetric(
                  horizontal: AppSpacing.lg,
                  vertical: AppSpacing.md,
                )
              : const EdgeInsets.symmetric(
                  horizontal: AppSpacing.lg,
                  vertical: AppSpacing.xl,
                ),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppRadius.lg),
            border: Border.all(
              color: selected ? colors.primary : colors.border,
              width: selected ? 1.5 : 1,
            ),
          ),
          child: Row(
            children: [
              Container(
                width: compact ? 40 : 56,
                height: compact ? 40 : 56,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: colors.chipBackground,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
                child: Icon(icon, color: colors.primary),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style:
                          (compact
                                  ? context.text.titleSmall
                                  : context.text.titleMedium)
                              ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      description,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              JzRadio(selected: selected),
            ],
          ),
        ),
      ),
    );
  }
}

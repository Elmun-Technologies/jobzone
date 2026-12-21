import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/supabase/supabase_providers.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/enums/enums.dart';
import '../../../shared/widgets/snackbars.dart';
import '../../profile/data/cv_repository.dart';
import '../../profile/data/profile_repository.dart';

class SeekingStatusPage extends ConsumerStatefulWidget {
  const SeekingStatusPage({super.key});

  @override
  ConsumerState<SeekingStatusPage> createState() => _SeekingStatusPageState();
}

class _SeekingStatusPageState extends ConsumerState<SeekingStatusPage> {
  Object? _pending;
  bool _confirming = false;
  SeekingStatus? _failed;

  String _label(BuildContext c, SeekingStatus s) => switch (s) {
    SeekingStatus.activelyLooking => c.l10n.seekingActive,
    SeekingStatus.openToOffers => c.l10n.seekingOpen,
    SeekingStatus.notLooking => c.l10n.seekingNot,
  };

  String _desc(BuildContext c, SeekingStatus s) => switch (s) {
    SeekingStatus.activelyLooking => c.l10n.seekingActiveDesc,
    SeekingStatus.openToOffers => c.l10n.seekingOpenDesc,
    SeekingStatus.notLooking => c.l10n.seekingNotDesc,
  };

  Future<void> _select(SeekingStatus status) async {
    if (_pending != null) return;
    final profile = ref.read(currentProfileProvider).asData?.value;
    if (profile == null || profile.role != UserRole.jobSeeker) return;
    final scope = ProviderScope.containerOf(context, listen: false);
    final owner = ref.read(currentUserIdProvider);
    final request = Object();
    bool current() =>
        mounted &&
        identical(request, _pending) &&
        ref.read(currentUserIdProvider) == owner;
    setState(() {
      _pending = request;
      _confirming = status == SeekingStatus.openToOffers;
      _failed = null;
    });
    try {
      if (status == SeekingStatus.openToOffers) {
        final l = context.l10n;
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (dialog) => AlertDialog(
            scrollable: true,
            title: Text(l.seekingOpen),
            content: Text(l.openToWorkHint),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialog, false),
                child: Text(l.cancel),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialog, true),
                child: Text(l.seekingConfirmOpen),
              ),
            ],
          ),
        );
        if (confirmed != true ||
            !current() ||
            !identical(
              profile,
              ref.read(currentProfileProvider).asData?.value,
            )) {
          return;
        }
        setState(() => _confirming = false);
      }
      await ref.read(cvRepositoryProvider).setSeekingStatus(status);
      // The screen can close before the write completes. Refresh only the
      // original account, even when the user has returned to their profile.
      if (scope.read(currentUserIdProvider) != owner) return;
      scope.invalidate(currentProfileProvider);
      if (current()) await scope.read(currentProfileProvider.future);
    } catch (e) {
      if (!mounted || !current()) return;
      setState(() => _failed = status);
      showErrorSnack(context, localizedError(context, e));
    } finally {
      if (current()) setState(() => _pending = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    ref.listen(currentUserIdProvider, (_, _) {
      setState(() {
        _pending = null;
        _failed = null;
      });
    });
    final async = ref.watch(currentProfileProvider);
    final busy = _pending != null || async.isLoading;
    Widget retry() => JzErrorState(
      title: l.errorTitle,
      message: l.errUnknown,
      retryLabel: l.retry,
      onRetry: () => ref.invalidate(currentProfileProvider),
    );

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.jobSeekingStatus),
            ),
            Expanded(
              child: async.when(
                loading: () => const JzLoader(),
                error: (_, _) => retry(),
                data: (profile) {
                  if (profile == null || profile.role != UserRole.jobSeeker) {
                    return retry();
                  }
                  final selected = profile.displaySeekingStatus;
                  return ListView(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.lg,
                      0,
                      AppSpacing.lg,
                      AppSpacing.lg,
                    ),
                    children: [
                      Center(
                        child: Container(
                          width: 64,
                          height: 64,
                          decoration: BoxDecoration(
                            color: colors.primary,
                            borderRadius: BorderRadius.circular(AppRadius.md),
                          ),
                          child: Icon(
                            profile.isOpenToWork
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                            color: context.colors.onPrimary,
                            size: 30,
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        profile.isOpenToWork
                            ? l.seekingStatusVisible
                            : l.seekingStatusSubtitle,
                        textAlign: TextAlign.center,
                        style: context.text.bodyMedium?.copyWith(
                          color: colors.textSecondary,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      SizedBox(
                        height: 3,
                        child: busy && !_confirming
                            ? const LinearProgressIndicator()
                            : null,
                      ),
                      const SizedBox(height: AppSpacing.md),
                      for (final s in SeekingStatus.values)
                        Padding(
                          padding: const EdgeInsets.only(bottom: AppSpacing.md),
                          child: _StatusRow(
                            label: _label(context, s),
                            description: _desc(context, s),
                            selected: selected == s,
                            onTap: busy || selected == s
                                ? null
                                : () => _select(s),
                          ),
                        ),
                      if (_failed case final failed?)
                        TextButton.icon(
                          onPressed: busy ? null : () => _select(failed),
                          icon: const Icon(Icons.refresh),
                          label: Text(l.retry),
                        ),
                    ],
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatusRow extends StatelessWidget {
  const _StatusRow({
    required this.label,
    required this.description,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final String description;
  final bool selected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Semantics(
      checked: selected,
      inMutuallyExclusiveGroup: true,
      enabled: onTap != null,
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.md),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: JzRadio(selected: selected),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: context.text.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      description,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                        height: 1.4,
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

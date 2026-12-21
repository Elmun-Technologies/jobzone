import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../app/router/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';

/// A direct link may not have a previous route. Keep a way out even if the
/// vacancy has disappeared or the network cannot load it.
class JobRouteState extends StatelessWidget {
  const JobRouteState({super.key, this.onRetry, this.child});

  final VoidCallback? onRetry;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return SafeArea(
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: JzTopBar(backFallback: () => context.go(Routes.home)),
          ),
          Expanded(
            child:
                child ??
                (onRetry != null
                    ? JzErrorState(
                        title: l.errorTitle,
                        message: l.errUnknown,
                        retryLabel: l.retry,
                        onRetry: onRetry!,
                      )
                    : JzEmptyState(
                        icon: Icons.work_off_outlined,
                        title: l.applicationVacancyUnavailable,
                        action: OutlinedButton.icon(
                          onPressed: () =>
                              context.pushReplacement(Routes.search),
                          icon: const Icon(Icons.search_rounded),
                          label: Text(l.search),
                        ),
                      )),
          ),
        ],
      ),
    );
  }
}

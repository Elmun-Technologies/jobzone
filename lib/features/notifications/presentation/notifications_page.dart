import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/widgets/snackbars.dart';
import '../application/notifications_providers.dart';
import '../domain/notification.dart';
import 'notification_display.dart';

class NotificationsPage extends ConsumerWidget {
  const NotificationsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final async = ref.watch(notificationsControllerProvider);
    final unread = (async.value ?? const []).where((n) => !n.isRead).length;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(
                title: l.notifications,
                actions: [if (unread > 0) _NewBadge(count: unread)],
              ),
            ),
            Expanded(
              child: async.when(
                loading: () => const TileListSkeleton(),
                error: (_, _) => JzErrorState(
                  title: l.errorTitle,
                  message: l.errUnknown,
                  retryLabel: l.retry,
                  onRetry: () =>
                      ref.invalidate(notificationsControllerProvider),
                ),
                data: (items) => items.isEmpty
                    ? JzEmptyState(
                        icon: Icons.notifications_none_rounded,
                        title: l.noNotificationsTitle,
                        message: l.noNotificationsBody,
                      )
                    : _GroupedList(items: items),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _NewBadge extends StatelessWidget {
  const _NewBadge({required this.count});
  final int count;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: 6,
      ),
      decoration: BoxDecoration(
        color: colors.primary,
        borderRadius: BorderRadius.circular(AppRadius.pill),
      ),
      child: Text(
        '$count ${context.l10n.newLabel}',
        style: context.text.labelMedium?.copyWith(
          color: colors.onPrimary,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _GroupedList extends ConsumerWidget {
  const _GroupedList({required this.items});
  final List<AppNotification> items;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final hasUnread = items.any((n) => !n.isRead);
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final yesterday = today.subtract(const Duration(days: 1));

    final groups = <String, List<AppNotification>>{};
    for (final n in items) {
      final d = DateTime(n.createdAt.year, n.createdAt.month, n.createdAt.day);
      final key = d == today
          ? l.today
          : (d == yesterday ? l.yesterday : l.earlier);
      (groups[key] ??= []).add(n);
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        0,
        AppSpacing.lg,
        AppSpacing.lg,
      ),
      children: [
        for (final (i, entry) in groups.entries.indexed) ...[
          Padding(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Flexible(
                  child: Text(
                    entry.key.toUpperCase(),
                    style: context.text.labelMedium?.copyWith(
                      color: context.colors.textSecondary,
                      letterSpacing: 1,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                // Only once (first group), and only while unread rows exist.
                if (i == 0 && hasUnread) ...[
                  const SizedBox(width: AppSpacing.md),
                  Flexible(
                    child: GestureDetector(
                      onTap: () async {
                        try {
                          await ref
                              .read(notificationsControllerProvider.notifier)
                              .markAllRead();
                        } catch (e) {
                          if (context.mounted) {
                            showErrorSnack(context, localizedError(context, e));
                          }
                        }
                      },
                      child: Text(
                        l.markAllRead,
                        textAlign: TextAlign.end,
                        style: context.text.labelMedium?.copyWith(
                          color: context.colors.primary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          for (final n in entry.value) _NotificationTile(notification: n),
        ],
      ],
    );
  }
}

class _NotificationTile extends ConsumerWidget {
  const _NotificationTile({required this.notification});
  final AppNotification notification;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.colors;
    final unread = !notification.isRead;
    final body = notificationBody(context, notification);
    return InkWell(
      onTap: () => _open(context, ref),
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              height: 44,
              width: 44,
              decoration: BoxDecoration(
                color: colors.chipBackground,
                shape: BoxShape.circle,
              ),
              child: Icon(
                notificationIcon(notification.type),
                color: colors.primary,
                size: 22,
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          notificationTitle(context, notification),
                          style: context.text.titleSmall?.copyWith(
                            fontWeight: unread
                                ? FontWeight.w700
                                : FontWeight.w600,
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Text(
                        _relativeTime(context, notification.createdAt),
                        style: context.text.labelSmall?.copyWith(
                          color: colors.textSecondary,
                        ),
                      ),
                    ],
                  ),
                  if (body != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      body,
                      style: context.text.bodySmall?.copyWith(
                        color: colors.textSecondary,
                        height: 1.4,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (unread) ...[
              const SizedBox(width: AppSpacing.sm),
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: colors.primary,
                    shape: BoxShape.circle,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  // Mark read on tap, then deep-link by type — this completes the alert loop:
  // tapping a job-match notification opens the matching vacancy.
  void _open(BuildContext context, WidgetRef ref) {
    final dest = notificationDestination(notification);
    if (!notification.isRead) {
      unawaited(
        ref
            .read(notificationsControllerProvider.notifier)
            .markRead(notification.id)
            .catchError((Object e) {
              if (dest == null && context.mounted) {
                showErrorSnack(context, localizedError(context, e));
              }
            }),
      );
    }
    if (dest != null) context.push(dest);
  }

  String _relativeTime(BuildContext context, DateTime t) {
    final l = context.l10n;
    final diff = DateTime.now().difference(t);
    if (diff.inMinutes < 1) return l.relNow;
    if (diff.inMinutes < 60) return l.relMinutes(diff.inMinutes);
    if (diff.inHours < 24) return l.relHours(diff.inHours);
    if (diff.inDays < 7) return l.relDays(diff.inDays);
    return DateFormat.MMMd().format(t);
  }
}

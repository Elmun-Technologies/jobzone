import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../jobs/presentation/category_label.dart';
import '../../notifications/data/telegram_repository.dart';
import '../data/telegram_channels_repository.dart';

/// The Yolla Telegram network inside the app: what the channels are, how a
/// vacancy reaches them, and the real list of active channels to join.
///
/// Only what is configured renders: the main-channel button needs a main
/// channel with a public handle, the bot button needs the bot's username
/// (stored by the server, 0116; `TELEGRAM_BOT` as the fallback), and a
/// section with no channels is left out.
class TelegramChannelsPage extends ConsumerWidget {
  const TelegramChannelsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final async = ref.watch(telegramChannelsProvider);
    final bot = ref.watch(telegramBotUsernameProvider).value ?? '';
    return JzScaffold(
      title: l.tgChTitle,
      body: async.when(
        loading: () => const JzLoader(),
        error: (_, _) => JzErrorState(
          title: l.errorTitle,
          message: l.errUnknown,
          retryLabel: l.retry,
          onRetry: () => ref.invalidate(telegramChannelsProvider),
        ),
        data: (channels) => RefreshIndicator(
          onRefresh: () => ref.refresh(telegramChannelsProvider.future),
          child: _ChannelsBody(channels: channels, bot: bot),
        ),
      ),
    );
  }
}

Future<void> _open(String url) async {
  await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
}

class _ChannelsBody extends StatelessWidget {
  const _ChannelsBody({required this.channels, required this.bot});
  final List<TelegramChannel> channels;
  final String bot;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final main = channels
        .where((c) => c.kind == TelegramChannelKind.main)
        .firstOrNull;
    final trades =
        channels
            .where(
              (c) =>
                  c.kind == TelegramChannelKind.trade ||
                  c.kind == TelegramChannelKind.pair,
            )
            .toList()
          ..sort((a, b) => a.categoryName.compareTo(b.categoryName));
    final daily = channels
        .where((c) => c.kind == TelegramChannelKind.daily)
        .toList();
    final regions =
        channels.where((c) => c.kind == TelegramChannelKind.region).toList()
          ..sort((a, b) => (a.region ?? '').compareTo(b.region ?? ''));

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.all(AppSpacing.lg),
      children: [
        _Hero(mainUrl: main?.url, botUrl: telegramBotUrl(bot)),
        const SizedBox(height: AppSpacing.xl),
        if (channels.isEmpty)
          JzEmptyState(
            icon: Icons.campaign_outlined,
            title: l.tgChEmptyTitle,
            message: l.tgChEmptyBody,
          ),
        if (main != null) ...[
          _SectionTitle(title: l.tgChMain),
          _ChannelTile(channel: main, subtitle: l.tgChMainHint),
          const SizedBox(height: AppSpacing.xl),
        ],
        if (daily.isNotEmpty) ...[
          _SectionTitle(title: l.tgChDaily, hint: l.tgChDailyHint),
          for (final c in daily)
            _ChannelTile(channel: c, subtitle: c.region ?? ''),
          const SizedBox(height: AppSpacing.xl),
        ],
        if (trades.isNotEmpty) ...[
          _SectionTitle(title: l.tgChTrades, hint: l.tgChTradesHint),
          for (final c in trades)
            _ChannelTile(
              channel: c,
              subtitle: [
                localizedCategory(l, name: c.categoryName),
                ?c.region,
              ].join(' · '),
            ),
          const SizedBox(height: AppSpacing.xl),
        ],
        if (regions.isNotEmpty) ...[
          _SectionTitle(title: l.tgChRegions, hint: l.tgChRegionsHint),
          for (final c in regions)
            _ChannelTile(channel: c, subtitle: c.region ?? ''),
          const SizedBox(height: AppSpacing.xl),
        ],
        _SectionTitle(title: l.tgChFlowTitle),
        _Steps(items: [l.tgChFlow1, l.tgChFlow2, l.tgChFlow3, l.tgChFlow4]),
        const SizedBox(height: AppSpacing.xl),
        _Safety(),
        const SizedBox(height: AppSpacing.xl),
      ],
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero({required this.mainUrl, required this.botUrl});
  final String? mainUrl;
  final String? botUrl;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.xl),
      decoration: BoxDecoration(
        color: JzColors.brandInk,
        borderRadius: BorderRadius.circular(AppRadius.xl),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.sm),
            decoration: BoxDecoration(
              color: colors.accent,
              borderRadius: BorderRadius.circular(AppRadius.md),
            ),
            child: Icon(Icons.send_rounded, color: colors.onGold, size: 22),
          ),
          const SizedBox(height: AppSpacing.lg),
          Text(
            l.tgChHeroTitle,
            style: context.text.headlineSmall?.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            l.tgChHeroBody,
            style: context.text.bodyMedium?.copyWith(color: Colors.white70),
          ),
          if (mainUrl != null || botUrl != null)
            const SizedBox(height: AppSpacing.lg),
          if (mainUrl != null)
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: colors.accent,
                  foregroundColor: colors.onGold,
                ),
                onPressed: () => _open(mainUrl!),
                child: Text(l.tgChJoinMain),
              ),
            ),
          if (mainUrl != null && botUrl != null)
            const SizedBox(height: AppSpacing.sm),
          if (botUrl != null)
            SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.white,
                  side: const BorderSide(color: Colors.white38),
                ),
                onPressed: () => _open(botUrl!),
                child: Text(l.tgChOpenBot),
              ),
            ),
        ],
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, this.hint});
  final String title;
  final String? hint;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: context.text.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          if (hint != null) ...[
            const SizedBox(height: AppSpacing.xxs),
            Text(
              hint!,
              style: context.text.bodySmall?.copyWith(
                color: context.colors.textSecondary,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _ChannelTile extends StatelessWidget {
  const _ChannelTile({required this.channel, required this.subtitle});
  final TelegramChannel channel;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final url = channel.url;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Material(
        color: colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          onTap: url == null ? null : () => _open(url),
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Row(
              children: [
                // Every channel is titled "Yolla — …", so a first letter
                // would make them all look alike; the kind says more.
                CircleAvatar(
                  radius: 20,
                  backgroundColor: channel.kind == TelegramChannelKind.main
                      ? colors.textPrimary
                      : colors.surface,
                  child: Icon(
                    switch (channel.kind) {
                      TelegramChannelKind.main => Icons.campaign_rounded,
                      TelegramChannelKind.region => Icons.place_outlined,
                      TelegramChannelKind.daily => Icons.today_outlined,
                      _ => Icons.work_outline_rounded,
                    },
                    size: 20,
                    color: channel.kind == TelegramChannelKind.main
                        ? colors.surface
                        : colors.textPrimary,
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        channel.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.text.titleSmall,
                      ),
                      if (subtitle.isNotEmpty || channel.handle != null)
                        Text(
                          [
                            if (subtitle.isNotEmpty) subtitle,
                            ?channel.handle,
                          ].join(' · '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.text.bodySmall?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                    ],
                  ),
                ),
                if (url != null) ...[
                  const SizedBox(width: AppSpacing.sm),
                  Text(
                    l.tgChJoin,
                    style: context.text.labelLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Steps extends StatelessWidget {
  const _Steps({required this.items});
  final List<String> items;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Column(
      children: [
        for (var i = 0; i < items.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 28,
                  height: 28,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: i == items.length - 1
                        ? colors.textPrimary
                        : colors.chipBackground,
                    shape: BoxShape.circle,
                  ),
                  child: Text(
                    '${i + 1}',
                    style: context.text.labelMedium?.copyWith(
                      color: i == items.length - 1
                          ? colors.surface
                          : colors.textPrimary,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(items[i], style: context.text.bodyMedium),
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _Safety extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        border: Border.all(color: colors.cardBorder),
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.shield_outlined, color: colors.warning, size: 20),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  l.tgChSafetyTitle,
                  style: context.text.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          for (final s in [l.tgChSafety1, l.tgChSafety2, l.tgChSafety3])
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.xs),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 7, right: 8),
                    child: Container(
                      width: 5,
                      height: 5,
                      decoration: BoxDecoration(
                        color: colors.textSecondary,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                  Expanded(child: Text(s, style: context.text.bodySmall)),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

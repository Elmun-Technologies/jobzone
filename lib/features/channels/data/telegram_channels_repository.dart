import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';

/// Which slice of the feed a channel carries (migration 0101): every vacancy,
/// one trade, one region, or one trade in one region (the 0058 pair); or the
/// work paid by the day or the shift, of every trade (0164).
enum TelegramChannelKind { main, trade, region, pair, daily }

/// One active channel of the Yolla Telegram network, as the admin CMS
/// mapped it. The same rows drive the web `/telegram` page.
class TelegramChannel {
  const TelegramChannel({
    required this.id,
    required this.kind,
    required this.title,
    required this.handle,
    required this.categoryName,
    required this.region,
    this.inviteUrl,
  });

  final String id;
  final TelegramChannelKind kind;

  /// Channel name as the team entered it, or the handle as a fallback.
  final String title;

  /// Public `@handle`: the CMS username, or the one Telegram gave a channel
  /// that registered itself (0108). A numeric chat id cannot be linked, so it
  /// is never shown.
  final String? handle;

  /// Empty for the main, region and daily channels, which carry every trade.
  final String categoryName;

  /// Canonical viloyat, or null for the main and trade-wide channels.
  final String? region;

  /// The invite link the bot made for a channel without a handle (0167).
  final String? inviteUrl;

  /// `t.me` link: the public handle, else the invite link; null for a private
  /// channel that has none yet.
  String? get url =>
      handle == null ? inviteUrl : 'https://t.me/${handle!.substring(1)}';

  static final _username = RegExp(r'^[A-Za-z0-9_]{4,64}$');
  static final _invite = RegExp(
    r'^https://t\.me/(\+|joinchat/)[A-Za-z0-9_-]{8,64}$',
  );

  /// Parses a `telegram_channels` row joined with `job_categories(name)`.
  /// Returns null for a row with nothing to show (no title, no handle).
  static TelegramChannel? fromRow(Map<String, dynamic> row) {
    final chatId = '${row['chat_id'] ?? ''}'.trim();
    final username = '${row['username'] ?? ''}'.trim();
    // Same rule as the web `/telegram` page (lib/data/telegram-channels.ts).
    final handle = chatId.startsWith('@') && chatId.length > 1
        ? chatId
        : (_username.hasMatch(username) ? '@$username' : null);
    final invite = '${row['invite_url'] ?? ''}';
    final rawTitle = '${row['title'] ?? ''}'.trim();
    final title = rawTitle.isNotEmpty ? rawTitle : (handle ?? '');
    if (title.isEmpty) return null;
    final category = row['job_categories'];
    final categoryName = category is Map ? '${category['name'] ?? ''}' : '';
    final hasCategory = row['category_id'] != null;
    final region = (row['region'] as String?)?.trim();
    final hasRegion = region != null && region.isNotEmpty;
    final kind = row['daily'] == true
        ? TelegramChannelKind.daily
        : hasCategory
        ? (hasRegion ? TelegramChannelKind.pair : TelegramChannelKind.trade)
        : (hasRegion ? TelegramChannelKind.region : TelegramChannelKind.main);
    return TelegramChannel(
      id: '${row['id']}',
      kind: kind,
      title: title,
      handle: handle,
      categoryName: categoryName,
      region: hasRegion ? region : null,
      inviteUrl: _invite.hasMatch(invite) ? invite : null,
    );
  }
}

/// Reads the active channels of the network. Without a backend there is no
/// network to show, so the list is empty (the product never renders demo
/// data).
class TelegramChannelsRepository {
  TelegramChannelsRepository(this._ref);

  final Ref _ref;

  Future<List<TelegramChannel>> list() async {
    if (!Env.hasSupabase) return const [];
    final rows = await _ref
        .read(supabaseClientProvider)
        .from('telegram_channels')
        // Every column: a server without 0164 has no `daily` to ask for.
        .select('*, job_categories(name)')
        .eq('is_active', true);
    return [
      for (final r in (rows as List).cast<Map<String, dynamic>>())
        ?TelegramChannel.fromRow(r),
    ];
  }
}

final telegramChannelsRepositoryProvider = Provider<TelegramChannelsRepository>(
  (ref) => TelegramChannelsRepository(ref),
);

final telegramChannelsProvider = FutureProvider<List<TelegramChannel>>(
  (ref) => ref.read(telegramChannelsRepositoryProvider).list(),
);

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';

/// Whether the signed-in user's Telegram is linked (+ the linked username).
class TelegramLink {
  const TelegramLink({required this.linked, this.username});
  final bool linked;
  final String? username;
}

/// Links/unlinks the user's Telegram for notification delivery. The actual
/// link row is created by the `telegram-webhook` edge function after the user
/// sends the one-time token to the bot; this repo mints the token and reads
/// status. Offline, it simulates a link so the UI is demoable.
class TelegramRepository {
  TelegramRepository(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;
  bool _offlineLinked = false;

  Future<TelegramLink> status() async {
    if (!_live) {
      return TelegramLink(
        linked: _offlineLinked,
        username: _offlineLinked ? 'demo' : null,
      );
    }
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) return const TelegramLink(linked: false);
    final row = await client
        .from('telegram_links')
        .select('username')
        .eq('profile_id', uid)
        .maybeSingle();
    return TelegramLink(
      linked: row != null,
      username: row?['username'] as String?,
    );
  }

  /// Mints a one-time token to send to the bot as `/start <token>`. Offline
  /// simulates an immediate link and returns a demo token.
  Future<String> startLink() async {
    if (!_live) {
      _offlineLinked = true;
      return 'demo-token';
    }
    final res = await _ref
        .read(supabaseClientProvider)
        .rpc('start_telegram_link');
    return '$res';
  }

  /// The Yollla bot's username. The server stores it when the token is
  /// checked (0116, `telegram_bot_username()`), so the app needs no build
  /// flag; `TELEGRAM_BOT` stays as the fallback. Empty when no bot is set up.
  Future<String> botUsername() async {
    const fallback = Env.telegramBot;
    if (!_live) return fallback;
    try {
      final res = await _ref
          .read(supabaseClientProvider)
          .rpc('telegram_bot_username');
      final name = res is String ? res.trim() : '';
      return isValidBotUsername(name) ? name : fallback;
    } catch (_) {
      return fallback;
    }
  }

  Future<void> unlink() async {
    if (!_live) {
      _offlineLinked = false;
      return;
    }
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) return;
    await client.from('telegram_links').delete().eq('profile_id', uid);
  }
}

final _botUsername = RegExp(r'^[A-Za-z0-9_]{5,32}$');

/// A Telegram bot username as t.me accepts it (same rule as the web).
bool isValidBotUsername(String name) => _botUsername.hasMatch(name);

/// The bot's `t.me` link with an optional `/start` payload, or null when no
/// bot is configured.
String? telegramBotUrl(String bot, {String? start}) {
  if (!isValidBotUsername(bot)) return null;
  return start == null || start.isEmpty
      ? 'https://t.me/$bot'
      : 'https://t.me/$bot?start=${Uri.encodeQueryComponent(start)}';
}

final telegramRepositoryProvider = Provider<TelegramRepository>(
  (ref) => TelegramRepository(ref),
);

final telegramStatusProvider = FutureProvider<TelegramLink>(
  (ref) => ref.read(telegramRepositoryProvider).status(),
);

/// The bot username, read once per session from the server.
final telegramBotUsernameProvider = FutureProvider<String>(
  (ref) => ref.read(telegramRepositoryProvider).botUsername(),
);

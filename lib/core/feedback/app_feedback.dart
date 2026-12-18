import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../storage/local_cache.dart';

/// The Yolla sound and touch layer: one short haptic per meaningful action and
/// a few brand sounds (message sent, message received, application sent).
///
/// Everything is off until [AppFeedback.init] runs in `bootstrap()`, so widget
/// and unit tests (which never call it) touch no audio or haptic channel.
/// Every call is fire-and-forget and swallows platform errors: feedback must
/// never break the action it decorates.
abstract final class AppFeedback {
  static bool _ready = false;
  static bool _sounds = true;
  static bool _haptics = true;

  /// Volume for the brand sounds. They are UI cues, not media, so they sit
  /// well below full scale.
  static const double _volume = 0.6;

  static final Map<YollaSound, AudioPlayer> _players = {};

  static bool get soundsEnabled => _sounds;
  static bool get hapticsEnabled => _haptics;

  /// Reads the user's toggles and arms the layer. Called once from
  /// `bootstrap()`.
  static Future<void> init(SharedPreferences prefs) async {
    _sounds = prefs.getBool(CacheKeys.soundsEnabled) ?? true;
    _haptics = prefs.getBool(CacheKeys.hapticsEnabled) ?? true;
    _ready = true;
    try {
      // Mix with whatever the user is listening to and respect the iOS
      // silent switch: a job app must never pause someone's music.
      await AudioPlayer.global.setAudioContext(
        AudioContextConfig(
          focus: AudioContextConfigFocus.mixWithOthers,
          respectSilence: true,
        ).build(),
      );
    } catch (_) {
      // Unsupported platform: the default context is fine.
    }
  }

  static void setSoundsEnabled(bool value) => _sounds = value;
  static void setHapticsEnabled(bool value) => _haptics = value;

  // ---- Haptics -------------------------------------------------------------

  /// A light tap: primary buttons.
  static void tap() => _haptic(HapticFeedback.lightImpact);

  /// A selection tick: tab switches, toggles, bookmarks.
  static void select() => _haptic(HapticFeedback.selectionClick);

  /// Something worked.
  static void successHaptic() => _haptic(HapticFeedback.mediumImpact);

  /// Something failed.
  static void error() => _haptic(HapticFeedback.heavyImpact);

  // ---- Moments (haptic + sound) --------------------------------------------

  /// The user's chat message went out.
  static void messageSent() {
    tap();
    _play(YollaSound.send);
  }

  /// A new message arrived in the open chat.
  static void messageReceived() {
    select();
    _play(YollaSound.receive);
  }

  /// An application was sent: the app's main success moment.
  static void applicationSent() {
    successHaptic();
    _play(YollaSound.success);
  }

  // ---- Internals -----------------------------------------------------------

  static void _haptic(Future<void> Function() fire) {
    if (!_ready || !_haptics || kIsWeb) return;
    fire().catchError((Object _) {});
  }

  static void _play(YollaSound sound) {
    if (!_ready || !_sounds) return;
    try {
      final player = _players.putIfAbsent(sound, () {
        final p = AudioPlayer(playerId: 'yolla_${sound.name}');
        p.setPlayerMode(PlayerMode.lowLatency).catchError((Object _) {});
        p.setReleaseMode(ReleaseMode.stop).catchError((Object _) {});
        return p;
      });
      player
          .play(AssetSource(sound.asset), volume: _volume)
          .catchError((Object _) {});
    } catch (_) {
      // A missing audio backend just means silence.
    }
  }
}

/// The brand sounds bundled under `assets/sounds/`. Made with ElevenLabs
/// sound effects for Yolla and trimmed to UI length.
enum YollaSound {
  send('sounds/yolla_send.mp3'),
  receive('sounds/yolla_receive.mp3'),
  success('sounds/yolla_success.mp3');

  const YollaSound(this.asset);

  /// Path relative to `assets/` (audioplayers adds the prefix).
  final String asset;
}

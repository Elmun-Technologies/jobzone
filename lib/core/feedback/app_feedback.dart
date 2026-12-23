import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../storage/local_cache.dart';

/// Action feedback is opt-out, foreground only, and silent before bootstrap.
/// Trigger completion cues at the write boundary, never from a build method.
abstract final class AppFeedback {
  static bool _ready = false;
  static bool _sounds = true;
  static bool _haptics = true;
  static bool _vibrator = false;
  static FeedbackAudio? _audio;

  /// `MainActivity.kt` answers this on Android.
  static const vibration = MethodChannel('io.jobzone.jobzone/vibration');

  static bool get soundsEnabled => _sounds;
  static bool get hapticsEnabled => _haptics;
  static bool get _active =>
      _ready &&
      WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;

  static Future<void> init(
    SharedPreferences prefs, {
    FeedbackAudio? audio,
  }) async {
    _sounds = prefs.getBool(CacheKeys.soundsEnabled) ?? true;
    _haptics = prefs.getBool(CacheKeys.hapticsEnabled) ?? true;
    _vibrator = false;
    unawaited(_findVibrator());
    _ready = true;
    _audio = null;
    try {
      final output = audio ?? FeedbackAudio();
      await output.configure();
      _audio = output;
    } catch (_) {
      // Never fall back to a media session that may ignore the silent switch.
      // Touch feedback remains independent of the audio plugin.
    }
  }

  static void setSoundsEnabled(bool value) => _sounds = value;
  static void setHapticsEnabled(bool value) => _haptics = value;

  static void tap() => _haptic('tap', HapticFeedback.lightImpact);
  static void select() => _haptic('select', HapticFeedback.selectionClick);
  static void successHaptic() =>
      _haptic('success', HapticFeedback.mediumImpact);
  static void error() => _haptic('error', HapticFeedback.heavyImpact);

  static void messageSent() {
    tap();
    _play(YollaSound.send);
  }

  static void messageReceived() {
    select();
    _play(YollaSound.receive);
  }

  /// A quiet, short cue for a persisted bookmark or draft. Removing a
  /// bookmark just gets the selection tick.
  static void saved() {
    select();
    _play(YollaSound.send, volume: 0.3);
  }

  /// Reserved for a confirmed application, publication or payment.
  static void confirmed() {
    successHaptic();
    _play(YollaSound.success);
  }

  /// Android's own touch feedback is off or too weak to feel on many phones,
  /// so there the app drives the vibrator itself ([cue]). iOS, and an Android
  /// device without one, get the platform's [standard] feedback.
  static void _haptic(String cue, Future<void> Function() standard) {
    if (!_active || !_haptics || kIsWeb) return;
    final fire = _vibrator
        ? () => vibration.invokeMethod<void>('vibrate', cue)
        : standard;
    unawaited(Future.sync(fire).catchError((Object _) {}));
  }

  /// Startup never waits for this: until the answer comes, and without one,
  /// the standard feedback is used.
  static Future<void> _findVibrator() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      _vibrator = await vibration.invokeMethod<bool>('available') ?? false;
    } catch (_) {
      // No channel on this build.
    }
  }

  static void _play(YollaSound sound, {double volume = 0.6}) {
    final audio = _audio;
    if (!_active || !_sounds || audio == null) return;
    unawaited(
      Future.sync(() => audio.play(sound, volume)).catchError((Object _) {}),
    );
  }
}

/// Small platform boundary so tests can verify cues without an audio device.
class FeedbackAudio {
  final _players = <YollaSound, AudioPlayer>{};
  final _starting = <YollaSound>{};

  static AudioContext get context => AudioContext(
    // iOS ambient already mixes with other audio. Adding mixWithOthers
    // explicitly is invalid for this category.
    iOS: AudioContextIOS(category: AVAudioSessionCategory.ambient),
    android: const AudioContextAndroid(
      contentType: AndroidContentType.sonification,
      usageType: AndroidUsageType.assistanceSonification,
      audioFocus: AndroidAudioFocus.none,
    ),
  );

  Future<void> configure() => AudioPlayer.global.setAudioContext(context);

  Future<void> play(YollaSound sound, double volume) async {
    if (!_starting.add(sound)) return;
    try {
      final player = _players.putIfAbsent(
        sound,
        () => AudioPlayer(playerId: 'yolla_${sound.name}'),
      );
      // Android's low-latency player has no completion event. Reset the
      // stream before playing it again, even if the sound has already ended.
      if (player.state == PlayerState.playing) await player.stop();
      if (player.releaseMode != ReleaseMode.stop) {
        await player.setReleaseMode(ReleaseMode.stop);
      }
      if (!AppFeedback._active || !AppFeedback.soundsEnabled) return;
      await player.play(
        AssetSource(sound.asset),
        volume: volume,
        mode: !kIsWeb && defaultTargetPlatform == TargetPlatform.android
            ? PlayerMode.lowLatency
            : null,
      );
    } finally {
      _starting.remove(sound);
    }
  }
}

/// The brand sounds bundled under `assets/sounds/`.
enum YollaSound {
  send('sounds/yolla_send.mp3'),
  receive('sounds/yolla_receive.mp3'),
  success('sounds/yolla_success.mp3');

  const YollaSound(this.asset);
  final String asset;
}

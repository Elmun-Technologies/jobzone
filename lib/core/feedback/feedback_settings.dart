import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../storage/local_cache.dart';
import 'app_feedback.dart';

/// The two switches in Settings: brand sounds and vibration.
class FeedbackSettings {
  const FeedbackSettings({required this.sounds, required this.haptics});

  final bool sounds;
  final bool haptics;
}

/// Persists the sound/vibration switches and keeps [AppFeedback] in step.
class FeedbackSettingsController extends Notifier<FeedbackSettings> {
  @override
  FeedbackSettings build() {
    final prefs = ref.read(sharedPreferencesProvider);
    return FeedbackSettings(
      sounds: prefs.getBool(CacheKeys.soundsEnabled) ?? true,
      haptics: prefs.getBool(CacheKeys.hapticsEnabled) ?? true,
    );
  }

  Future<void> setSounds(bool value) async {
    state = FeedbackSettings(sounds: value, haptics: state.haptics);
    AppFeedback.setSoundsEnabled(value);
    await ref
        .read(sharedPreferencesProvider)
        .setBool(CacheKeys.soundsEnabled, value);
  }

  Future<void> setHaptics(bool value) async {
    state = FeedbackSettings(sounds: state.sounds, haptics: value);
    AppFeedback.setHapticsEnabled(value);
    await ref
        .read(sharedPreferencesProvider)
        .setBool(CacheKeys.hapticsEnabled, value);
    // Let the user feel the change they just made.
    if (value) AppFeedback.select();
  }
}

final feedbackSettingsProvider =
    NotifierProvider<FeedbackSettingsController, FeedbackSettings>(
      FeedbackSettingsController.new,
    );

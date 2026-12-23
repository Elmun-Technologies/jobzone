package io.jobzone.jobzone

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // The other end is AppFeedback (lib/core/feedback/app_feedback.dart).
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "io.jobzone.jobzone/vibration",
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "available" -> result.success(vibrator()?.hasVibrator() == true)
                "vibrate" -> {
                    vibrate(call.arguments as? String)
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun vibrator(): Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }

    private fun vibrate(cue: String?) {
        val normal = VibrationEffect.DEFAULT_AMPLITUDE
        val effect = when (cue) {
            "select" -> VibrationEffect.createOneShot(25, normal)
            "tap" -> VibrationEffect.createOneShot(35, normal)
            "success" -> VibrationEffect.createOneShot(60, 255)
            "error" -> VibrationEffect.createWaveform(longArrayOf(0, 50, 80, 50), -1)
            else -> return
        }
        val vibrator = vibrator() ?: return
        // A short effect with no stated use counts as touch feedback, which the
        // phone's own setting mutes. Yolla has its own switch for it.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            vibrator.vibrate(
                effect,
                VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA),
            )
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(
                effect,
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build(),
            )
        }
    }
}

import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/feedback/app_feedback.dart';
import 'package:jobzone/core/feedback/feedback_settings.dart';
import 'package:jobzone/core/storage/local_cache.dart';
import 'package:jobzone/design_system/design_system.dart';
import 'package:jobzone/features/applications/application/applications_controller.dart';
import 'package:jobzone/features/applications/data/applications_repository.dart';
import 'package:jobzone/features/applications/domain/application.dart';
import 'package:jobzone/features/jobs/application/bookmarks_controller.dart';
import 'package:jobzone/features/jobs/domain/job.dart';
import 'package:jobzone/features/jobs/presentation/widgets/job_bookmark_button.dart';
import 'package:jobzone/localization/generated/app_localizations.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _job = Job(
  id: 'job',
  companyId: 'co',
  title: 'Cook',
  companyName: 'Kitchen',
);

class _Audio implements FeedbackAudio {
  final sounds = <YollaSound>[];
  bool setupFailure = false;
  bool playFailure = false;
  @override
  Future<void> configure() async {
    if (setupFailure) throw StateError('audio unavailable');
  }

  @override
  Future<void> play(YollaSound sound, double volume) async {
    if (playFailure) throw StateError('missing asset');
    sounds.add(sound);
  }
}

class _DeferredPrefs extends Fake implements SharedPreferences {
  final stored = Completer<bool>();

  @override
  List<String>? getStringList(String key) => null;
  @override
  Future<bool> setStringList(String key, List<String> value) => stored.future;
}

class _Applications extends Fake implements ApplicationsRepository {
  bool fail = false;
  bool refresh = false;

  @override
  Future<List<Application>> myApplications() async {
    if (refresh) throw StateError('read failed');
    return [];
  }

  @override
  Future<void> apply({
    required Job job,
    String? coverLetter,
    Map<String, dynamic>? answers,
    String? resumeId,
  }) async {
    if (fail) throw StateError('write failed');
    refresh = true;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late SharedPreferences prefs;
  late _Audio audio;
  late List<String> touches;
  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    audio = _Audio();
    touches = [];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
          if (call.method == 'HapticFeedback.vibrate') {
            touches.add(call.arguments as String);
          }
          return null;
        });
    await AppFeedback.init(prefs, audio: audio);
  });

  test('sound context respects the OS and leaves other audio playing', () {
    final context = FeedbackAudio.context;
    expect(context.iOS.category, AVAudioSessionCategory.ambient);
    expect(context.iOS.options, isEmpty);
    expect(context.android.audioFocus, AndroidAudioFocus.none);
    expect(context.android.usageType, AndroidUsageType.assistanceSonification);
  });

  testWidgets('feedback settings persist independently and survive reload', (
    tester,
  ) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final scope = ProviderContainer(
      overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
    );
    addTearDown(scope.dispose);
    final settings = scope.read(feedbackSettingsProvider.notifier);
    await settings.setSounds(false);
    AppFeedback.confirmed();
    expect(audio.sounds, isEmpty);
    expect(touches, ['HapticFeedbackType.mediumImpact']);
    await settings.setHaptics(false);
    await settings.setSounds(true);
    await AppFeedback.init(prefs, audio: audio);
    AppFeedback.confirmed();
    expect(touches, hasLength(1));
    expect(audio.sounds, [YollaSound.success]);
  });

  testWidgets(
    'silent in background and optional audio failures cannot interrupt touch feedback',
    (tester) async {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      AppFeedback.saved();
      expect(audio.sounds, isEmpty);
      expect(touches, isEmpty);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      audio.playFailure = true;
      AppFeedback.saved();
      await tester.pump();
      audio.setupFailure = true;
      audio.playFailure = false;
      await AppFeedback.init(prefs, audio: audio);
      AppFeedback.confirmed();
      expect(touches, hasLength(2));
      expect(audio.sounds, isEmpty);
    },
  );

  group('on a phone with a vibrator', () {
    late List<String> cues;
    late bool present;
    setUp(() {
      cues = [];
      present = true;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(AppFeedback.vibration, (call) async {
            if (call.method == 'available') return present;
            cues.add(call.arguments as String);
            return null;
          });
    });
    tearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(AppFeedback.vibration, null);
    });

    void every() {
      AppFeedback.select();
      AppFeedback.tap();
      AppFeedback.successHaptic();
      AppFeedback.error();
    }

    testWidgets('Android drives it, until the switch is off', (tester) async {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await AppFeedback.init(prefs, audio: audio);
      await tester.pump();
      every();
      await tester.pump();
      expect(cues, ['select', 'tap', 'success', 'error']);
      expect(touches, isEmpty);
      AppFeedback.setHapticsEnabled(false);
      every();
      await tester.pump();
      expect(cues, hasLength(4));
      expect(touches, isEmpty);
    });

    testWidgets('a device without one keeps the standard feedback', (
      tester,
    ) async {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      present = false;
      await AppFeedback.init(prefs, audio: audio);
      await tester.pump();
      every();
      await tester.pump();
      expect(cues, isEmpty);
      expect(touches, hasLength(4));
    });

    testWidgets(
      'iOS keeps the standard feedback',
      (tester) async {
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await AppFeedback.init(prefs, audio: audio);
        await tester.pump();
        every();
        await tester.pump();
        expect(cues, isEmpty);
        expect(touches, hasLength(4));
      },
      variant: TargetPlatformVariant.only(TargetPlatform.iOS),
    );
  });

  testWidgets('failed bookmark and a duplicate tap make no success cue', (
    tester,
  ) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final delayed = _DeferredPrefs();
    final scope = ProviderContainer(
      overrides: [sharedPreferencesProvider.overrideWithValue(delayed)],
    );
    addTearDown(scope.dispose);
    await scope.read(bookmarksControllerProvider.future);
    final controller = scope.read(bookmarksControllerProvider.notifier);
    final pending = controller.setSaved('job', save: true);
    expect(
      await controller.setSaved('job', save: true),
      BookmarkResult.unchanged,
    );
    expect(audio.sounds, isEmpty);
    expect(touches, isEmpty);
    delayed.stored.complete(false);
    expect(await pending, BookmarkResult.failed);
    expect(controller.isBookmarked('job'), isFalse);
    expect(audio.sounds, isEmpty);
    expect(touches, isEmpty);
  });

  testWidgets(
    'card and detail share one saved state, with reduced motion and no second chime on removal',
    (tester) async {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
          child: MaterialApp(
            theme: AppTheme.light(),
            locale: const Locale('en'),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const Scaffold(
              body: MediaQuery(
                data: MediaQueryData(disableAnimations: true),
                child: Row(
                  children: [
                    JobBookmarkButton(job: _job),
                    JobBookmarkButton(job: _job, circular: true),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final buttons = find.byType(JobBookmarkButton);
      await tester.tap(buttons.first);
      await tester.pumpAndSettle();
      expect(find.text('Job saved'), findsOneWidget);
      expect(find.byIcon(Icons.bookmark_rounded), findsNWidgets(2));
      expect(
        find.descendant(of: buttons, matching: find.byType(AnimatedSwitcher)),
        findsNothing,
      );
      expect(prefs.getStringList(CacheKeys.bookmarks), ['job']);
      expect(audio.sounds, [YollaSound.send]);
      expect(touches, ['HapticFeedbackType.selectionClick']);
      await tester.tap(buttons.last);
      await tester.pumpAndSettle();
      expect(prefs.getStringList(CacheKeys.bookmarks), isEmpty);
      expect(find.byIcon(Icons.bookmark_border_rounded), findsNWidgets(2));
      expect(audio.sounds, hasLength(1));
      expect(touches, hasLength(2));
    },
  );

  testWidgets(
    'failed application makes no cue, committed write chimes once even if refresh fails',
    (tester) async {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      final repo = _Applications()..fail = true;
      final scope = ProviderContainer(
        overrides: [applicationsRepositoryProvider.overrideWithValue(repo)],
      );
      addTearDown(scope.dispose);
      await scope.read(applicationsControllerProvider.future);
      final notifier = scope.read(applicationsControllerProvider.notifier);
      await expectLater(notifier.apply(job: _job), throwsStateError);
      expect(audio.sounds, isEmpty);
      expect(touches, isEmpty);
      repo.fail = false;
      await notifier.apply(job: _job);
      await tester.pump(Duration.zero);
      expect(audio.sounds, [YollaSound.success]);
      expect(touches, ['HapticFeedbackType.mediumImpact']);
    },
  );

  testWidgets(
    'disabled and completion-only CTAs do not pulse on tap, reduced motion is static',
    (tester) async {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      int pressed = 0;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          home: Scaffold(
            body: MediaQuery(
              data: const MediaQueryData(disableAnimations: true),
              child: Column(
                children: [
                  JzPrimaryButton(label: 'Next', onPressed: () => pressed++),
                  JzPrimaryButton(
                    label: 'Save',
                    hapticOnPress: false,
                    onPressed: () => pressed++,
                  ),
                  JzPrimaryButton(
                    label: 'Pending',
                    loading: true,
                    onPressed: () => pressed++,
                  ),
                  const JzPrimaryButton(label: 'Disabled'),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final buttons = find.byType(JzPrimaryButton);
      expect(
        find.descendant(of: buttons, matching: find.byType(AnimatedScale)),
        findsNothing,
      );
      expect(find.byType(CircularProgressIndicator), findsNothing);
      for (var i = 0; i < 4; i++) {
        await tester.tap(buttons.at(i));
        await tester.pump();
      }
      expect(pressed, 2);
      expect(touches, ['HapticFeedbackType.lightImpact']);
    },
  );
}

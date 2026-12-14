import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/ai_screening/data/ai_screening_repository.dart';
import 'package:jobzone/features/ai_screening/domain/ai_screening.dart';

/// A repository the widget tests script: it records each call and answers
/// from what the test put in. A queued exception is thrown instead.
class FakeScreeningRepository implements AiScreeningRepository {
  MyScreening? screening;
  JobScreeningState? job;
  ScreeningDetail? scorecard;

  /// Every call, in order: "start:uz", "submit:[1, -1]", "turn:Salom"…
  final calls = <String>[];

  /// What `turn` answers next, in order: an [InterviewReply] or an exception.
  final turns = <Object>[];

  /// Run after a successful step, to move [screening] / [job] on.
  void Function(String call)? onCall;

  /// Thrown by the next employer or candidate RPC, once.
  Object? nextError;

  void _did(String call) {
    calls.add(call);
    final e = nextError;
    if (e != null) {
      nextError = null;
      throw e;
    }
    onCall?.call(call);
  }

  @override
  Future<MyScreening?> mine(String applicationId) async => screening;

  @override
  Future<Map<String, ScreeningStatus>> mineAll() async => const {};

  @override
  Future<void> start(String applicationId, String lang) async =>
      _did('start:$lang');

  @override
  Future<void> decline(String applicationId) async => _did('decline');

  @override
  Future<void> submitTest(String applicationId, List<int> answers) async =>
      _did('submit:$answers');

  @override
  Future<InterviewReply> turn(String applicationId, String text) async {
    calls.add('turn:$text');
    final next = turns.removeAt(0);
    if (next is InterviewReply) {
      onCall?.call('turn:$text');
      return next;
    }
    throw next;
  }

  @override
  Future<ScreeningQuota> quota() async => job?.quota ?? ScreeningQuota.off;

  @override
  Future<JobScreeningState> jobState(String jobId) async => job!;

  @override
  Future<ScreeningDetail?> detail(String applicationId) async => scorecard;

  @override
  Future<void> setJobScreening(
    String jobId, {
    required String track,
    required bool enabled,
    required int shortlistSize,
  }) async => _did('set:$track:$enabled:$shortlistSize');

  @override
  Future<void> buyPack(int size) async => _did('buy:$size');
}

/// Brings [finder] fully into view (building it first when a lazy list has
/// not reached it), so a tap lands on it and not on what covers the edge.
Future<void> reach(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      200,
      scrollable: find.byType(Scrollable).first,
    );
  }
  await tester.ensureVisible(finder);
  await tester.pump(const Duration(milliseconds: 300));
}

/// [reach], then tap.
Future<void> tapOn(WidgetTester tester, Finder finder) async {
  await reach(tester, finder);
  await tester.tap(finder);
}

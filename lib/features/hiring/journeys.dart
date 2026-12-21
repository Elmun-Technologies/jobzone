import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../app/router/routes.dart';
import '../../design_system/theme/app_colors.dart';
import '../../core/config/env.dart';
import '../../core/feedback/app_feedback.dart';
import '../../core/supabase/supabase_providers.dart';
import '../../core/utils/money.dart';
import '../../localization/l10n_extension.dart';
import '../applications/application/applications_controller.dart';
import '../jobs/domain/job.dart';
import '../jobs/presentation/util/job_labels.dart';
import 'terms.dart';
import 'clock.dart';
part 'actions.dart';
part 'learning.dart';

typedef RowData = Map<String, dynamic>;

enum Journey { shifts, tomorrow, employer, applicant, learn }

final journeyRows = FutureProvider.autoDispose.family<List<RowData>, Journey>((
  ref,
  page,
) async {
  final owner = ref.watch(currentUserIdProvider);
  if (!Env.hasSupabase) return [];
  final db = ref.watch(supabaseClientProvider);
  if (page == Journey.shifts || page == Journey.tomorrow) {
    final day = shiftDay(DateTime.now(), page == Journey.shifts ? 0 : 1);
    return db
        .from('shift_board')
        .select()
        .gte('shift_start', day.toIso8601String())
        .lt('shift_start', day.add(const Duration(days: 1)).toIso8601String())
        .order('shift_start');
  }
  if (owner == null) return [];
  if (page == Journey.learn) {
    return db.from('course_completions').select('course,id,completed_at');
  }
  final employer = page == Journey.employer;
  final results = await Future.wait<dynamic>([
    db.rpc<List>('hiring_inbox', params: {'employer': employer}),
    db.from('my_shifts').select().eq('employer', employer).order('shift_start'),
  ]);
  final shifts = (results[1] as List).cast<RowData>();
  final ids = shifts.map((r) => r['id']).toSet();
  final items = (results[0] as List).cast<RowData>().where(
    (r) => !ids.contains(r['application_id']),
  );
  return [
    ...items.where((r) => r['overdue'] == true),
    ...shifts,
    ...items.where((r) => r['overdue'] != true),
  ];
});

String _label(BuildContext c, Journey j) {
  final l = c.l10n;
  return switch (j) {
    Journey.shifts || Journey.tomorrow => 'Yolla Smena',
    Journey.employer => l.journeyQueue,
    Journey.applicant => l.journeyInbox,
    Journey.learn => l.journeyLearn,
  };
}

class JourneyLink extends ConsumerWidget {
  const JourneyLink(this.page, {super.key});
  final Journey page;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!Env.hasSupabase ||
        page != Journey.shifts && ref.watch(currentUserIdProvider) == null) {
      return const SizedBox.shrink();
    }
    final inbox = page == Journey.employer || page == Journey.applicant;
    final rows = inbox ? ref.watch(journeyRows(page)).asData?.value : null;
    final count =
        rows
            ?.where(
              (r) => page == Journey.employer
                  ? r['overdue'] == true
                  : r['state'] == 'offered' || r['state'] == 'reserved',
            )
            .length ??
        0;
    return ListTile(
      leading: Badge.count(
        count: count,
        isLabelVisible: count > 0,
        child: Icon(
          page == Journey.learn
              ? Icons.school_outlined
              : Icons.calendar_month_outlined,
        ),
      ),
      title: Text(_label(context, page)),
      subtitle: count > 0 && page == Journey.employer
          ? Text(context.l10n.journeyLate)
          : null,
      trailing: const Icon(Icons.chevron_right),
      onTap: () => Navigator.of(
        context,
      ).push(MaterialPageRoute<void>(builder: (_) => JourneyPage(page))),
    );
  }
}

class JourneyPage extends ConsumerStatefulWidget {
  const JourneyPage(this.page, {super.key});
  final Journey page;
  @override
  ConsumerState<JourneyPage> createState() => _JourneyState();
}

class _JourneyState extends ConsumerState<JourneyPage> {
  late Journey page = widget.page;
  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final public = page == Journey.shifts || page == Journey.tomorrow;
    final rows = ref.watch(journeyRows(page));
    return Scaffold(
      appBar: AppBar(
        title: Text(_label(context, page)),
        actions: [
          IconButton(
            tooltip: l.retry,
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(journeyRows(page)),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            if (public)
              SegmentedButton<Journey>(
                style: SegmentedButton.styleFrom(
                  selectedBackgroundColor: JzColors.light.accent,
                  selectedForegroundColor: JzColors.brandInk,
                ),
                segments: [
                  ButtonSegment(
                    value: Journey.shifts,
                    label: Text(l.journeyToday),
                  ),
                  ButtonSegment(
                    value: Journey.tomorrow,
                    label: Text(l.journeyTomorrow),
                  ),
                ],
                selected: {page},
                onSelectionChanged: (v) => setState(() => page = v.single),
              ),
            Expanded(
              child: rows.when(
                skipLoadingOnRefresh: false,
                skipLoadingOnReload: false,
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (_, _) => Center(
                  child: TextButton(
                    onPressed: () => ref.invalidate(journeyRows(page)),
                    child: Text(l.journeyRetry),
                  ),
                ),
                data: (data) {
                  if (!public && ref.watch(currentUserIdProvider) == null) {
                    return Center(child: Text(l.signIn));
                  }
                  if (page == Journey.learn) return _Lessons(data);
                  if (data.isEmpty) {
                    return Center(
                      child: Text(public ? l.journeyEmpty : l.journeyNoItems),
                    );
                  }
                  return ListView.separated(
                    separatorBuilder: (_, _) => const SizedBox(height: 12),
                    padding: const EdgeInsets.all(12),
                    itemCount: data.length,
                    itemBuilder: (context, i) {
                      final row = data[i];
                      return _ActionCard(
                        row,
                        page,
                        key: ValueKey((
                          page,
                          row['id'] ?? row['application_id'],
                          row['revision'],
                          row['state'],
                        )),
                      );
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

String _amount(num v, String? code) =>
    '${groupDigits(v)} ${code == "UZS" ? uzsLabel() : code ?? ""}';
final _stats = FutureProvider.autoDispose.family<RowData?, (String, bool)>((
  ref,
  key,
) async {
  ref.watch(currentUserIdProvider);
  if (!Env.hasSupabase) return null;
  final db = ref.watch(supabaseClientProvider);
  final data =
      await db.rpc('job_insights', params: {'p_id': key.$1}) as RowData?;
  if (key.$2 && data != null) {
    data['shift'] = await db
        .from('shift_board')
        .select()
        .eq('id', key.$1)
        .maybeSingle();
  }
  return data;
});

class JobInsights extends ConsumerWidget {
  const JobInsights(this.job, {super.key});
  final Job job;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final d = ref.watch(_stats((job.id, job.isDaily))).asData?.value;
    if (d == null) return const SizedBox.shrink();
    final l = context.l10n;
    String pay(num value) =>
        '${_amount(value, job.currency)} ${salaryPeriodLabel(context, job.salaryPeriod) ?? ""}';
    final items = <String, String>{
      if (d['fixed'] != null) l.journeyFixed: pay(d['fixed']),
      if ((d['bonus'] ?? 0) > 0) l.journeyBonus: pay(d['bonus']),
      if (d['median'] != null)
        l.journeyMarket:
            '${pay(d["median"])} · ${job.region ?? ""} · ${d["sample"]} ${l.journeySample}',
      if (d['reply_hours'] != null)
        l.journeyResponse:
            '${d["reply_hours"]} ${l.journeyHours} · ${d["replies"]} ${l.journeyAnswers}',
      if (d['prompt_rate'] != null) l.journeyPromptRate: '${d["prompt_rate"]}%',
      if (d['paid_rate'] != null) l.journeyPaidRate: '${d["paid_rate"]}%',
      if (d['quality'] != null) l.journeyQuality: '${d["quality"]}/100',
      if (d['matched']?.isNotEmpty == true)
        l.journeyMatched: d['matched'].join(' · '),
      if (d['missing']?.isNotEmpty == true)
        l.journeyMissing: d['missing'].join(' · '),
    };
    if (items.isEmpty && d['shift'] == null) return const SizedBox.shrink();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (d['shift'] != null) _ShiftInfo(d['shift']),
            for (final e in items.entries) ...[
              Text(e.key, style: Theme.of(context).textTheme.bodySmall),
              Text(e.value, style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(height: 10),
            ],
            if (d['missing']?.isNotEmpty == true)
              const JourneyLink(Journey.learn),
          ],
        ),
      ),
    );
  }
}

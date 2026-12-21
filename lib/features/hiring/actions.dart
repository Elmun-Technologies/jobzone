part of 'journeys.dart';

String _stamp(String iso) => localStamp(DateTime.parse(iso));

class _ShiftInfo extends StatelessWidget {
  const _ShiftInfo(this.row);
  final RowData row;
  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final theme = Theme.of(context);
    final tokens = theme.extension<JzColors>();
    final start = _stamp(row['shift_start']);
    final end = _stamp(row['shift_end']);
    final until = start.substring(0, 10) == end.substring(0, 10)
        ? end.substring(end.length - 5)
        : end;
    Widget detail(IconData icon, String text) => Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 18, color: tokens?.textSecondary),
        const SizedBox(width: 8),
        Expanded(child: Text(text, style: theme.textTheme.bodyMedium)),
      ],
    );
    return Column(
      spacing: 8,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          _amount(row["fixed_pay"], row["currency"]),
          style: theme.textTheme.titleLarge?.copyWith(
            color: theme.brightness == Brightness.dark
                ? JzColors.dark.accent
                : null,
            fontWeight: FontWeight.w800,
          ),
        ),
        detail(Icons.place_outlined, row["address_text"] ?? ''),
        detail(Icons.schedule, '$start – $until · UTC+5'),
        detail(
          Icons.payments_outlined,
          '${l.journeyPayment} · ${_stamp(row["shift_pay_at"])}',
        ),
        if (row["remaining"] != null)
          detail(
            Icons.people_outline,
            '${l.journeyPlaces} · ${row["remaining"]}',
          ),
      ],
    );
  }
}

class _ActionCard extends ConsumerStatefulWidget {
  const _ActionCard(this.row, this.page, {super.key});
  final RowData row;
  final Journey page;
  @override
  ConsumerState<_ActionCard> createState() => _ActionState();
}

class _ActionState extends ConsumerState<_ActionCard> {
  bool pending = false;
  DateTime? first, second;
  RowData get row => widget.row;
  bool get employer => widget.page == Journey.employer;
  bool get shift => row['shift_start'] != null;
  Future<void> run(String action, String label, [String? slot]) async {
    if (pending) return;
    if (shift || action == 'cancel') {
      final yes = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(row['title']),
          content: Text('$label?'),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(c, false),
              child: Text(c.l10n.cancel),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: Text(label),
            ),
          ],
        ),
      );
      if (yes != true || !mounted) return;
    }
    setState(() => pending = true);
    try {
      final db = ref.read(supabaseClientProvider);
      if (shift) {
        await db.rpc(
          'shift_action',
          params: {'p_id': row['id'], 'p_action': action},
        );
      } else {
        await db.rpc(
          'interview_reply',
          params: {
            'p_application': row['application_id'],
            'p_action': action,
            'p_revision': row['revision'],
            'p_time': ?slot,
            if (action == 'offer')
              'p_slots': [first!.toIso8601String(), ?second?.toIso8601String()],
          },
        );
      }
      if (!mounted) return;
      AppFeedback.confirmed();
      ref.invalidate(journeyRows);
      ref.invalidate(_stats);
      ref.invalidate(applicationsControllerProvider);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(context.l10n.journeyError)));
        ref.invalidate(journeyRows(widget.page));
      }
    } finally {
      if (mounted) setState(() => pending = false);
    }
  }

  Widget action(String key, String label, [String? slot]) => OutlinedButton(
    onPressed: pending || key == 'offer' && first == null
        ? null
        : () => run(key, label, slot),
    child: Text(label),
  );
  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final state = row['state'];
    final now = DateTime.now();
    final upcoming = shift && DateTime.parse(row['shift_start']).isAfter(now);
    final ended = shift && !DateTime.parse(row['shift_end']).isAfter(now);
    final public = row['remaining'] != null;
    final name = switch (state) {
      'offered' => l.journeyOffered,
      'accepted' => l.journeyAccepted,
      'declined' => l.journeyDeclined,
      'cancelled' => l.journeyCancelled,
      'reserved' => l.journeyReserved,
      'paid' => l.journeyPaid,
      'disputed' => l.journeyDisputed,
      'finished' => l.journeyFinished,
      _ => row['overdue'] == true ? l.journeyLate : l.journeyWaiting,
    };
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          spacing: 8,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              [
                row['participant'],
                row['title'],
              ].whereType<String>().join(' · '),
              style: Theme.of(context).textTheme.titleMedium,
            ),
            if (!public)
              Text(
                name,
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  color: row['overdue'] == true
                      ? Theme.of(context).colorScheme.error
                      : null,
                ),
              ),
            if (shift) ...[
              _ShiftInfo(row),
              if (public)
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: JzColors.light.accent,
                    foregroundColor: JzColors.brandInk,
                  ),
                  onPressed: () => context.push(Routes.jobDetails(row['id'])),
                  child: Text(l.journeyDetails),
                ),
              if (employer && state == null && upcoming)
                action('reserve', l.journeyReserve),
              if (state == 'reserved' && upcoming)
                action('cancel', l.journeyCancel),
              if (employer && state == 'reserved' && ended)
                action('finish', l.journeyFinish),
              if (!employer &&
                  ended &&
                  ['reserved', 'finished', 'disputed'].contains(state))
                action('paid', l.journeyPaid),
              if (!employer &&
                  ['reserved', 'finished'].contains(state) &&
                  !DateTime.parse(row['shift_pay_at']).isAfter(now))
                action('dispute', l.journeyDispute),
            ] else ...[
              Text('${_stamp(row["applied_at"])} · UTC+5'),
              if (employer)
                TextButton(
                  onPressed: () => context.push(
                    Routes.employerApplicant(row['application_id']),
                  ),
                  child: Text(l.journeyProfile),
                ),
              if (row['chosen'] != null)
                Text(
                  '${_stamp(row["chosen"])} · UTC+5',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              if (state == 'offered') ...[
                for (final time in (row['slots'] as List).cast<String>())
                  if (!DateTime.parse(time).isAfter(now))
                    Text(l.journeyExpired)
                  else if (employer)
                    Text('${_stamp(time)} UTC+5')
                  else
                    action(
                      'accept',
                      '${l.journeyAccept} · ${_stamp(time)} UTC+5',
                      time,
                    ),
                if (!employer) action('decline', l.journeyDecline),
              ],
              if (employer && state != 'accepted')
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: Text(l.journeyOffer),
                  children: [
                    Text(l.journeyClock),
                    ClockField(
                      '${l.journeyOffer} 1',
                      first,
                      (t) => setState(() => first = t),
                    ),
                    ClockField(
                      '${l.journeyOffer} 2',
                      second,
                      (t) => setState(() => second = t),
                      optional: true,
                    ),
                    action('offer', l.journeyOffer),
                  ],
                ),
              if (state == 'accepted' || state == 'offered' && employer)
                action('cancel', l.journeyCancel),
            ],
          ],
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'terms.dart';

Future<DateTime?> pickLocalTime(
  BuildContext context,
  DateTime? selected,
) async {
  final today = tashkent(DateTime.now());
  final initial = selected == null ? today : tashkent(selected);
  final date = await showDatePicker(
    context: context,
    firstDate: today,
    lastDate: today.add(const Duration(days: 365)),
    initialDate:
        initial.isBefore(today) ||
            initial.isAfter(today.add(const Duration(days: 365)))
        ? today
        : initial,
  );
  if (date == null || !context.mounted) return null;
  final time = await showTimePicker(
    context: context,
    initialTime: TimeOfDay.fromDateTime(initial),
  );
  if (time == null) return null;
  return DateTime.utc(
    date.year,
    date.month,
    date.day,
    time.hour - 5,
    time.minute,
  );
}

class ClockField extends StatelessWidget {
  const ClockField(
    this.label,
    this.value,
    this.onChanged, {
    super.key,
    this.optional = false,
  });
  final String label;
  final DateTime? value;
  final ValueChanged<DateTime?> onChanged;
  final bool optional;
  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero,
    leading: const Icon(Icons.schedule),
    title: Text(label),
    subtitle: value == null ? const Text('UTC+5') : Text(localStamp(value!)),
    trailing: optional && value != null
        ? IconButton(
            tooltip: MaterialLocalizations.of(context).deleteButtonTooltip,
            onPressed: () => onChanged(null),
            icon: const Icon(Icons.close),
          )
        : null,
    onTap: () async {
      final t = await pickLocalTime(context, value);
      if (t != null && context.mounted) onChanged(t);
    },
  );
}

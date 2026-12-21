import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/supabase/supabase_providers.dart';
import '../../localization/l10n_extension.dart';

final _status = FutureProvider.autoDispose<Map<String, dynamic>?>((ref) async {
  if (ref.watch(currentUserIdProvider) == null) return null;
  return await ref.watch(supabaseClientProvider).rpc('referral_status');
});

class ReferralButton extends ConsumerWidget {
  const ReferralButton({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(_status).asData?.value == null) {
      return const SizedBox.shrink();
    }
    return IconButton(
      tooltip: context.l10n.journeyInviteCode,
      icon: const Icon(Icons.card_giftcard),
      onPressed: () =>
          showDialog<void>(context: context, builder: (_) => const _Referral()),
    );
  }
}

class _Referral extends ConsumerStatefulWidget {
  const _Referral();
  @override
  ConsumerState<_Referral> createState() => _ReferralState();
}

class _ReferralState extends ConsumerState<_Referral> {
  bool busy = false, failed = false;
  final field = TextEditingController();
  @override
  void dispose() {
    field.dispose();
    super.dispose();
  }

  Future<void> send(String action) async {
    if (busy) return;
    setState(() {
      busy = true;
      failed = false;
    });
    try {
      await ref
          .read(supabaseClientProvider)
          .rpc(
            'referral_action',
            params: {
              'p_action': action,
              if (action == 'redeem') 'p_code': field.text.trim(),
            },
          );
      if (mounted) ref.invalidate(_status);
    } catch (_) {
      if (mounted) setState(() => failed = true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final info = ref.watch(_status).asData?.value;
    return AlertDialog(
      scrollable: true,
      title: Text(l.journeyInviteCode),
      content: info == null
          ? Text(l.journeyRetry)
          : info['earned'] == true
          ? Text(l.journeyEarned)
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(l.journeyReward),
                if (info['code'] != null) ...[
                  SelectableText(info['code']),
                  TextButton(
                    onPressed: busy ? null : () => send('revoke'),
                    child: Text(l.journeyRevoke),
                  ),
                ] else
                  TextButton(
                    onPressed: busy ? null : () => send('issue'),
                    child: Text(l.journeyIssue),
                  ),
                TextField(
                  controller: field,
                  maxLength: 36,
                  decoration: InputDecoration(
                    labelText: l.journeyInviteCode,
                    errorText: failed ? l.journeyInvalid : null,
                  ),
                ),
                FilledButton(
                  onPressed: busy ? null : () => send('redeem'),
                  child: Text(l.journeyRedeem),
                ),
              ],
            ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text(MaterialLocalizations.of(context).closeButtonLabel),
        ),
      ],
    );
  }
}

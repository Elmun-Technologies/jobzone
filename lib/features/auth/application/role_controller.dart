import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../shared/enums/enums.dart';
import '../../../shared/providers/app_flags.dart';

/// Persists a role change: locally (so the router reacts immediately) and to
/// `profiles.role` when a backend is configured. Shared by the choose-role
/// screen and the in-app "switch role" entries.
Future<void> applyRole(WidgetRef ref, UserRole role) async {
  final client = Env.hasSupabase ? ref.read(supabaseClientProvider) : null;
  final uid = client?.auth.currentUser?.id;
  await ref.read(appFlagsProvider.notifier).setRole(role);
  if (client != null && uid != null && client.auth.currentUser?.id == uid) {
    // Best-effort: the local flag is the source of truth for routing, so a
    // transient backend write failure must not throw out of the UI callback.
    try {
      await client.from('profiles').update({'role': role.wire}).eq('id', uid);
    } catch (_) {}
  }
}

/// Turns a job seeker's account into an employer account, once they own a
/// company — the same rule as the web, where creating a company is what
/// makes an account an employer.
///
/// Unlike [applyRole] the server write is not best-effort: the role decides
/// which app every later sign-in opens, so if `profiles.role` can't be saved
/// this throws and the local flag stays as it was (the caller shows the
/// error and the person can retry).
Future<void> becomeEmployer(WidgetRef ref) async {
  if (Env.hasSupabase) {
    final client = ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) throw StateError('Not authenticated');
    await client
        .from('profiles')
        .update({'role': UserRole.employer.wire})
        .eq('id', uid);
    if (client.auth.currentUser?.id != uid) throw StateError('Account changed');
  }
  await ref.read(appFlagsProvider.notifier).setRole(UserRole.employer);
}

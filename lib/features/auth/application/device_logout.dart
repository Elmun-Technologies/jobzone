import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../shared/providers/app_flags.dart';
import '../../notifications/application/push_providers.dart';

/// Capture dependencies before signing out. The auth event may dispose the
/// originating page immediately, and also purges local account data at root.
Future<void> signOutOnDevice(WidgetRef ref) async {
  if (!Env.hasSupabase) {
    await ref.read(appFlagsProvider.notifier).reset();
    return;
  }

  final auth = ref.read(supabaseClientProvider).auth;
  final uid = auth.currentUser?.id;
  try {
    // RLS requires a live session, but a push service outage must not keep
    // someone signed in on a shared phone.
    await ref
        .read(pushServiceProvider)
        .unregister()
        .timeout(const Duration(seconds: 3));
  } catch (_) {
    // Re-registration binds the token to the next signed-in account.
  }
  if (auth.currentUser?.id != uid) return;
  try {
    await auth.signOut();
  } catch (_) {
    // Supabase removes the local session before contacting the auth server.
    if (auth.currentSession != null) rethrow;
  }
}

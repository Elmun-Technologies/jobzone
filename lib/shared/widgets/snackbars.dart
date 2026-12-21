import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/feedback/app_feedback.dart';
import '../../design_system/design_system.dart';
import '../../features/employer/data/employer_jobs_repository.dart';
import '../../localization/l10n_extension.dart';

void showErrorSnack(BuildContext context, String message) {
  AppFeedback.error();
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

void showInfoSnack(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

/// Visual acknowledgement only. A write may already have played a cue.
void showSuccessSnack(BuildContext context, String message) {
  final reduce = MediaQuery.disableAnimationsOf(context);
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        duration: const Duration(seconds: 2),
        content: Row(
          children: [
            const Icon(Icons.check_circle_outline_rounded, size: 20),
            const SizedBox(width: AppSpacing.sm),
            Expanded(child: Text(message)),
          ],
        ),
      ),
      snackBarAnimationStyle: reduce ? AnimationStyle.noAnimation : null,
    );
}

/// Maps a caught [error] to a localized, user-safe message so raw
/// PostgrestException / Auth internals are never shown to users (uz/ru/en).
/// Falls back to a generic "something went wrong".
String localizedError(BuildContext context, Object error) {
  final l = context.l10n;
  if (error is NoCompanyError) return l.errNoCompany;
  if (error is PostgrestException) {
    // guard_job_publish() (0066) refuses a 2nd+ market entry that carries no
    // paid tier order. The clients run the pay flow before they get here, so
    // this is a backstop — but "Xatolik yuz berdi" would leave the employer
    // with no idea that a payment is what's missing.
    if (error.message.contains('payment_required')) return l.errPaymentRequired;
    switch (error.code) {
      case '23502': // not_null_violation — most commonly jobs.company_id
        if ((error.message).contains('company_id')) return l.errNoCompany;
        break;
      case '23505': // unique_violation
        return l.alreadyExists;
      case '42501': // insufficient_privilege (RLS denied)
        return l.notAllowed;
    }
  }
  // The real reason (undefined column from an un-applied migration → 42703 /
  // PGRST204, a check/enum violation, a function 500…) is intentionally not
  // shown to users, but log it so it's visible in Logcat during dev/debug —
  // otherwise "something went wrong" is undiagnosable from the screen.
  _logError(error);
  return l.errUnknown;
}

/// Dev-only breadcrumb for errors we deliberately show as a generic message.
/// Includes the Postgrest code/details when present so a failed publish/write
/// can be traced without exposing raw DB internals to the user.
void _logError(Object error) {
  if (!kDebugMode) return;
  if (error is PostgrestException) {
    debugPrint(
      'jobzone error → PostgrestException '
      'code=${error.code} message=${error.message} details=${error.details}',
    );
  } else {
    debugPrint('jobzone error → $error');
  }
}

import 'package:supabase_flutter/supabase_flutter.dart';

/// Public, stable error codes raised by application migrations 0088 and 0089.
/// Match both the SQLSTATE and message so unrelated database errors stay
/// generic.
enum ApplicationOperationError {
  duplicate,
  requirementsChanged,
  jobUnavailable,
  invalidResume,
  withdrawalFinalStatus,
  alreadyWithdrawn,

  /// Inside a premium vacancy's early-access window (0109) only subscribers
  /// may apply; everyone else waits until it opens.
  earlyAccess,
  unknown,
}

ApplicationOperationError classifyApplicationOperationError(
  PostgrestException error,
) {
  if (error.code == '23505') return ApplicationOperationError.duplicate;
  if (error.code != 'P0001') return ApplicationOperationError.unknown;
  return switch (error.message) {
    'application_requirements_changed' =>
      ApplicationOperationError.requirementsChanged,
    'application_job_unavailable' => ApplicationOperationError.jobUnavailable,
    'application_invalid_resume' => ApplicationOperationError.invalidResume,
    'application_withdrawal_final_status' =>
      ApplicationOperationError.withdrawalFinalStatus,
    'application_already_withdrawn' =>
      ApplicationOperationError.alreadyWithdrawn,
    'early_access_required' => ApplicationOperationError.earlyAccess,
    _ => ApplicationOperationError.unknown,
  };
}

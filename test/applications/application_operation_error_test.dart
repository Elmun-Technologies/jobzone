import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/applications/data/application_operation_error.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

ApplicationOperationError _classify(String code, String message) =>
    classifyApplicationOperationError(
      PostgrestException(code: code, message: message),
    );

void main() {
  test('recognizes migration guard and duplicate codes', () {
    expect(
      _classify('P0001', 'application_requirements_changed'),
      ApplicationOperationError.requirementsChanged,
    );
    expect(
      _classify('P0001', 'application_job_unavailable'),
      ApplicationOperationError.jobUnavailable,
    );
    expect(
      _classify('P0001', 'application_invalid_resume'),
      ApplicationOperationError.invalidResume,
    );
    expect(
      _classify('P0001', 'application_withdrawal_final_status'),
      ApplicationOperationError.withdrawalFinalStatus,
    );
    expect(
      _classify('P0001', 'application_already_withdrawn'),
      ApplicationOperationError.alreadyWithdrawn,
    );
    expect(
      _classify('P0001', 'early_access_required'),
      ApplicationOperationError.earlyAccess,
    );
    expect(
      _classify('23505', 'duplicate'),
      ApplicationOperationError.duplicate,
    );
  });

  test('keeps unrelated database errors generic', () {
    expect(
      _classify('42501', 'application_job_unavailable'),
      ApplicationOperationError.unknown,
    );
    expect(
      _classify('P0001', 'unexpected internal error'),
      ApplicationOperationError.unknown,
    );
  });
}

import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/applications/data/application_operation_error.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

void main() {
  test('recognizes the migration guard and duplicate errors', () {
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: 'P0001',
        message: 'application_requirements_changed',
      )),
      ApplicationOperationError.requirementsChanged,
    );
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: 'P0001',
        message: 'application_job_unavailable',
      )),
      ApplicationOperationError.jobUnavailable,
    );
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: 'P0001',
        message: 'application_invalid_resume',
      )),
      ApplicationOperationError.invalidResume,
    );
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: 'P0001',
        message: 'application_withdrawal_final_status',
      )),
      ApplicationOperationError.withdrawalFinalStatus,
    );
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: 'P0001',
        message: 'application_already_withdrawn',
      )),
      ApplicationOperationError.alreadyWithdrawn,
    );
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: '23505',
        message: 'duplicate',
      )),
      ApplicationOperationError.duplicate,
    );
  });

  test('does not expose or misclassify unrelated database errors', () {
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: '42501',
        message: 'application_job_unavailable',
      )),
      ApplicationOperationError.unknown,
    );
    expect(
      classifyApplicationOperationError(const PostgrestException(
        code: 'P0001',
        message: 'unexpected internal error',
      )),
      ApplicationOperationError.unknown,
    );
  });
}

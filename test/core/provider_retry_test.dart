import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/utils/provider_retry.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

void main() {
  test('server answers are not retried', () {
    expect(appProviderRetry(0, const PostgrestException(message: 'x')), isNull);
    expect(appProviderRetry(0, const AuthException('x')), isNull);
  });

  test('programming errors are not retried', () {
    expect(appProviderRetry(0, StateError('x')), isNull);
  });

  test('network failures get two quick retries, then surface', () {
    final e = TimeoutException('slow');
    expect(appProviderRetry(0, e), isNotNull);
    expect(appProviderRetry(1, e), isNotNull);
    expect(appProviderRetry(2, e), isNull);
    expect(appProviderRetry(1, e)!.inSeconds, lessThan(2));
  });
}

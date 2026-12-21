import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/core/supabase/supabase_providers.dart';
import 'package:jobzone/features/employer/data/employer_jobs_repository.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show SupabaseClient;

void main() {
  test(
    'gateway confirmation queries this order, job and tier, never just the live job',
    () async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(() => server.close(force: true));
      Uri? requestUri;
      server.listen((request) async {
        requestUri = request.uri;
        request.response.headers.contentType = ContentType.json;
        request.response.write('[{"status":"pending"}]');
        await request.response.close();
      });
      final client = SupabaseClient('http://127.0.0.1:${server.port}', 'test');
      addTearDown(client.dispose);
      final container = ProviderContainer(
        overrides: [supabaseClientProvider.overrideWithValue(client)],
      );
      addTearDown(container.dispose);
      final result = await container
          .read(employerJobsRepositoryProvider)
          .listingOrderStatus(
            jobId: 'job1',
            orderId: 'order2',
            tierCode: 'tier_premium',
          );
      expect(result, 'pending');
      expect(requestUri!.path, endsWith('/promotion_orders'));
      expect(requestUri!.queryParameters, containsPair('id', 'eq.order2'));
      expect(requestUri!.queryParameters, containsPair('job_id', 'eq.job1'));
      expect(
        requestUri!.queryParameters,
        containsPair('product_code', 'eq.tier_premium'),
      );
    },
  );
}

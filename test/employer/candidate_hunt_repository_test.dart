import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/employer/data/candidate_hunt_repository.dart';
import 'package:jobzone/features/employer/domain/candidate_hunt.dart';
import 'package:supabase_flutter/supabase_flutter.dart'
    show PostgrestException, SupabaseClient;

void main() {
  test('the vacancy area takes precedence even if it has a city only', () {
    for (final key in ['city', 'region', 'district']) {
      final vacancy = HuntVacancy.fromOwnedJob({
        'title': 'Driver',
        'status': 'open',
        key: '  Andijon ',
      })!;
      expect(vacancy.area, 'Andijon');
      expect(vacancy.query('job', region: 'Buxoro', district: 'Kogon'), (
        jobId: 'job',
        region: null,
        district: null,
      ));
    }
    final vacancy = HuntVacancy.fromOwnedJob({
      'title': 'Driver',
      'status': 'open',
      'region': ' ',
    })!;
    expect(vacancy.query('job', region: ' Buxoro ', district: ' Kogon '), (
      jobId: 'job',
      region: 'Buxoro',
      district: 'Kogon',
    ));
    expect(vacancy.query('job', district: 'Kogon'), (
      jobId: 'job',
      region: null,
      district: null,
    ));
  });

  test('unowned, draft, blocked and expired vacancies are unavailable', () {
    for (final row in <Map<String, dynamic>?>[
      null,
      {'status': 'draft'},
      {'status': 'closed'},
      {'status': 'open', 'blocked_at': '2026-01-01'},
      {'status': 'open', 'expires_at': '2000-01-01'},
      {'status': 'open', 'expires_at': 'invalid'},
    ]) {
      expect(HuntVacancy.fromOwnedJob(row), isNull);
    }
  });

  test('no backend cannot produce an invitation or a match list', () async {
    const repo = CandidateHuntRepository(null);
    expect(await repo.vacancy('job'), isNull);
    expect(await repo.invite('job', 'person'), isA<HuntUnavailable>());
    await expectLater(
      repo.candidates((jobId: 'job', region: null, district: null)),
      throwsStateError,
    );
  });

  group('candidate RPC contract', () {
    late CandidateHuntRepository repo;
    late Uri uri;
    late Map<String, dynamic> body;
    Object? response;
    late int status;

    setUp(() async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      addTearDown(() => server.close(force: true));
      status = 200;
      response = null;
      server.listen((request) async {
        uri = request.uri;
        final input = await utf8.decoder.bind(request).join();
        body = input.isEmpty ? {} : jsonDecode(input);
        request.response.statusCode = status;
        if (status != 204) {
          request.response.headers.contentType = ContentType.json;
          request.response.write(jsonEncode(response));
        }
        await request.response.close();
      });
      final client = SupabaseClient('http://127.0.0.1:${server.port}', 'test');
      addTearDown(client.dispose);
      repo = CandidateHuntRepository(client);
    });

    test(
      'reads only owner-scoped vacancy fields, preserving server order',
      () async {
        response = [
          {
            'title': 'Driver',
            'status': 'open',
            'region': 'Andijon',
            'district': 'Asaka',
          },
        ];
        final job = await repo.vacancy('job');
        expect(job?.area, 'Andijon · Asaka');
        expect(uri.path, endsWith('/my_jobs'));
        expect(uri.queryParameters['id'], 'eq.job');
        expect(
          uri.queryParameters['select'],
          'title,status,blocked_at,expires_at,region,district,city',
        );
        response = [
          {
            'id': 'B',
            'score': 10,
            'location_level': 2,
            'desired_region': 'Andijon',
            'desired_district': 'Asaka',
            'worker_verified': true,
            'role_match': true,
            'skills_matched': 2,
          },
          {'id': 'A', 'score': 5, 'location_level': 1, 'city': 'private'},
          {'id': 'C', 'score': 3, 'location_level': 0},
        ];
        final people = await repo.candidates(job!.query('job'));
        expect(uri.path, endsWith('/rpc/local_candidates'));
        expect(body, {'p_job_id': 'job', 'p_region': null, 'p_district': null});
        expect(people.map((p) => p.id), ['B', 'A', 'C']);
        expect(people.first.desiredArea, 'Andijon · Asaka');
        expect(people.first.location, HuntLocation.districtOrCity);
        expect(people.first.verified && people.first.roleMatch, isTrue);
        expect(people.first.skillsMatched, 2);
        expect(people[1].location, HuntLocation.region);
        expect(people[1].desiredArea, isNull);
        expect(people.last.location, HuntLocation.none);

        await repo.candidates((
          jobId: 'job',
          region: 'Buxoro',
          district: 'Kogon',
        ));
        expect(body, {
          'p_job_id': 'job',
          'p_region': 'Buxoro',
          'p_district': 'Kogon',
        });
      },
    );

    test(
      'invites through the secure RPC and handles server quota refusals',
      () async {
        status = 204;
        expect(await repo.invite('job', 'B'), isA<HuntInvited>());
        expect(uri.path, endsWith('/rpc/invite_candidate'));
        expect(body, {'p_job_id': 'job', 'p_candidate': 'B'});
        status = 400;
        for (final count in [0, 12]) {
          response = {
            'code': 'P0001',
            'message': 'candidate_invite_limit',
            'hint': '$count',
          };
          final result = await repo.invite('job', 'B');
          expect((result as HuntLimit).count, count);
        }
        for (final key in [
          'job_not_open',
          'not authorized',
          'candidate_not_available',
        ]) {
          response = {'code': 'P0001', 'message': key};
          final result = await repo.invite('job', 'B');
          expect(
            (result as HuntUnavailable).vacancy,
            key != 'candidate_not_available',
          );
        }
        response = {'code': 'P0001', 'message': 'unrecognized'};
        await expectLater(
          repo.invite('job', 'B'),
          throwsA(isA<PostgrestException>()),
        );
      },
    );
  });
}

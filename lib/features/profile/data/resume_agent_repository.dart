import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../domain/resume_draft.dart';

/// The résumé agent (0154, edge function `resume-agent`). One call is one
/// step; the talk and the draft live on the page until the person saves.
///
/// Offline (no Supabase env: the unit-test substrate only) there is no agent.
class ResumeAgentRepository {
  ResumeAgentRepository(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;

  Future<ResumeDraft> load() async {
    if (!_live) return const ResumeDraft();
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) return const ResumeDraft();
    final read = await Future.wait<Object?>([
      client.from('profiles').select().eq('id', uid).maybeSingle(),
      client
          .from('experiences')
          .select()
          .eq('profile_id', uid)
          .order('start_date', ascending: false),
      client
          .from('educations')
          .select()
          .eq('profile_id', uid)
          .order('start_date', ascending: false),
      client
          .from('certifications')
          .select()
          .eq('profile_id', uid)
          .order('issued_date', ascending: false),
      client
          .from('profile_skills')
          .select('skills(name)')
          .eq('profile_id', uid),
    ]);
    List<Map<String, dynamic>> rows(int i) =>
        (read[i] as List).cast<Map<String, dynamic>>();
    return ResumeDraft.fromRows(
      profile: read[0] as Map<String, dynamic>? ?? const {},
      experiences: rows(1),
      educations: rows(2),
      certifications: rows(3),
      skills: [
        for (final row in rows(4))
          if (row['skills'] case {'name': final String name}) name,
      ],
    );
  }

  /// The person's last answer, or the file, put into the résumé. Throws a
  /// [ResumeAgentException].
  Future<AgentReply> step(
    ResumeDraft draft,
    List<AgentMessage> messages, {
    required String locale,
    Uint8List? file,
    String? mimeType,
  }) async {
    if (!_live) {
      throw const ResumeAgentException(ResumeAgentError.unavailable);
    }
    if (file != null && file.length > kMaxResumeFileBytes) {
      throw const ResumeAgentException(ResumeAgentError.fileTooLarge);
    }
    final Object? data;
    try {
      final res = await _ref
          .read(supabaseClientProvider)
          .functions
          .invoke(
            'resume-agent',
            body: {
              'aiConsent': true,
              'locale': locale,
              'draft': draft.toAgent(),
              'messages': [
                for (final m in messages)
                  {'role': m.mine ? 'person' : 'agent', 'text': m.text},
              ],
              if (file != null) 'fileBase64': base64Encode(file),
              'mimeType': ?mimeType,
            },
          );
      data = res.data;
    } catch (_) {
      throw const ResumeAgentException(ResumeAgentError.failed);
    }
    if (data is! Map) {
      throw const ResumeAgentException(ResumeAgentError.failed);
    }
    return AgentReply.read(draft, data.cast<String, dynamic>());
  }

  Future<void> save(ResumeDraft draft) async {
    if (!_live) return;
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    final res = await client.rpc(
      'save_my_resume',
      params: {'p_payload': draft.toPayload()},
    );
    if (res is! Map || res['ok'] != true) {
      throw const ResumeAgentException(ResumeAgentError.failed);
    }
    if (draft.skills.isNotEmpty) {
      await client.rpc('save_my_skills', params: {'p_names': draft.skills});
    }
    // The app's profile page and editor read the bio.
    if (uid != null && draft.summary.isNotEmpty) {
      await client
          .from('profiles')
          .update({'bio': draft.summary})
          .eq('id', uid);
    }
  }
}

final resumeAgentRepositoryProvider = Provider<ResumeAgentRepository>(
  ResumeAgentRepository.new,
);

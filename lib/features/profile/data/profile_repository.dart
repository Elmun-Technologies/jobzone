import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../../shared/enums/enums.dart';
import '../domain/user_profile.dart';
import 'cv_repository.dart';
import 'offline_profile.dart';

SeekingStatus _seekingStatusFromId(int? id) => switch (id) {
  2 => SeekingStatus.openToOffers,
  3 => SeekingStatus.notLooking,
  _ => SeekingStatus.activelyLooking,
};

String? _yearRange(Object? start, Object? end, bool current) {
  String? year(Object? d) {
    if (d == null) return null;
    final s = '$d';
    return s.length >= 4 ? s.substring(0, 4) : s;
  }

  final s = year(start);
  // An ongoing entry is an open range ("2021 –"): no English word baked into
  // the data layer — screens that want "Present" add it in their locale.
  if (current) return s == null ? null : '$s –';
  final e = year(end);
  if (s == null && e == null) return null;
  return [s, e].where((x) => x != null).join(' – ');
}

/// Loads the signed-in user's profile + key CV sections. Serves a sample
/// profile when no backend is configured (offline mode).
class ProfileRepository {
  ProfileRepository(this._ref);

  final Ref _ref;

  /// Offline profile assembled from the shared scalar store plus the CV lists
  /// owned by [CvRepository], so edits made on the edit screens are reflected.
  Future<UserProfile> _offlineProfile() async {
    final cv = _ref.read(cvRepositoryProvider);
    final exps = await cv.experiences();
    final edus = await cv.educations();
    final skills = await cv.skills();
    String? years(DateTime? s, DateTime? e, bool current) {
      final start = s?.year.toString();
      if (current) return start == null ? null : '$start –';
      final end = e?.year.toString();
      if (start == null && end == null) return null;
      return [start, end].where((x) => x != null).join(' – ');
    }

    return UserProfile(
      fullName: offlineProfile.fullName,
      headline: offlineProfile.headline,
      bio: offlineProfile.bio,
      avatarUrl: offlineProfile.avatarUrl,
      city: offlineProfile.city,
      country: offlineProfile.country,
      email: offlineProfile.email,
      phone: offlineProfile.phone,
      isOpenToWork: offlineProfile.isOpenToWork,
      shareCommuteArea: offlineProfile.shareCommuteArea,
      seekingStatus: offlineProfile.seekingStatus,
      role: offlineProfile.role,
      phoneVerified: offlineProfile.phoneVerified,
      workerVerified: offlineProfile.workerVerified,
      desiredPayMin: offlineProfile.desiredPayMin,
      desiredPayMax: offlineProfile.desiredPayMax,
      desiredPayCurrency: offlineProfile.desiredPayCurrency,
      availability: offlineProfile.availability,
      experiences: [
        for (final e in exps)
          ExperienceEntry(
            title: e.title,
            companyName: e.companyName,
            period: years(e.startDate, e.endDate, e.isCurrent),
            description: e.description,
          ),
      ],
      educations: [
        for (final e in edus)
          EducationEntry(
            school: e.school,
            degree: e.degree,
            period: years(e.startDate, e.endDate, e.isCurrent),
          ),
      ],
      skills: skills,
    );
  }

  Future<UserProfile?> load() async {
    if (!Env.hasSupabase) return _offlineProfile();

    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) return null;

    final results = await Future.wait<Object?>([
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
          .from('profile_skills')
          .select('skills(name)')
          .eq('profile_id', uid),
    ]);

    final p = results[0] as Map<String, dynamic>?;
    if (p == null) return null;
    final exp = results[1] as List;
    final edu = results[2] as List;
    final skillRows = results[3] as List;

    return UserProfile(
      fullName: p['full_name'] as String?,
      headline: p['headline'] as String?,
      // A résumé written on the web keeps its "About me" in `summary`.
      bio: (p['bio'] ?? p['summary']) as String?,
      avatarUrl: p['avatar_url'] as String?,
      city: p['city'] as String?,
      country: p['country'] as String?,
      email: p['email'] as String?,
      phone: p['phone'] as String?,
      isOpenToWork: p['is_open_to_work'] == true,
      shareCommuteArea: p['share_commute_area'] == true,
      seekingStatus: _seekingStatusFromId(p['seeking_status_id'] as int?),
      role: UserRole.fromWire(p['role'] as String?) ?? UserRole.jobSeeker,
      phoneVerified: p['phone_verified_at'] != null,
      workerVerified: p['worker_verified_at'] != null,
      desiredPayMin: p['desired_pay_min'] as num?,
      desiredPayMax: p['desired_pay_max'] as num?,
      desiredPayCurrency: (p['desired_pay_currency'] as String?) ?? 'UZS',
      availability: p['availability'] as String?,
      experiences: exp
          .map(
            (e) => ExperienceEntry(
              title: (e['title'] ?? '') as String,
              companyName: e['company_name'] as String?,
              period: _yearRange(
                e['start_date'],
                e['end_date'],
                (e['is_current'] ?? false) as bool,
              ),
              description: e['description'] as String?,
            ),
          )
          .toList(),
      educations: edu
          .map(
            (e) => EducationEntry(
              school: (e['school'] ?? '') as String,
              degree: e['degree'] as String?,
              period: _yearRange(
                e['start_date'],
                e['end_date'],
                (e['is_current'] ?? false) as bool,
              ),
            ),
          )
          .toList(),
      skills: skillRows
          .map((e) {
            final s = e['skills'];
            return s is Map ? (s['name'] as String? ?? '') : '';
          })
          .where((s) => s.isNotEmpty)
          .toList(),
    );
  }

  /// Marks the signed-in user's phone verified. Live: the `confirm_phone` RPC
  /// (gated on Supabase Auth's phone confirmation); offline: flips the demo flag.
  Future<void> confirmPhone() async {
    if (!Env.hasSupabase) {
      offlineProfile.phoneVerified = true;
      return;
    }
    await _ref.read(supabaseClientProvider).rpc('confirm_phone');
  }
}

final profileRepositoryProvider = Provider<ProfileRepository>(
  (ref) => ProfileRepository(ref),
);

final currentProfileProvider = FutureProvider<UserProfile?>(
  (ref) => ref.watch(profileRepositoryProvider).load(),
);

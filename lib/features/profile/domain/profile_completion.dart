import 'user_profile.dart';

/// One of the [ProfileCompletion.total] things a complete profile has, in the
/// order the checklist shows them.
enum ProfileItem {
  name,
  about,
  phone,
  email,
  location,
  experience,
  education,
  skills,
}

/// Single source of truth for "how complete is this profile?"
///
/// Profile hub and Your Profile used to compute two different fractions
/// (8 vs 10 flags), so the same seeker saw "75%" on one screen and "6/10"
/// on the next. Both now call [filled] / [total].
abstract final class ProfileCompletion {
  static const int total = 8;

  static int filled(
    UserProfile? p, {
    bool? hasExperiences,
    bool? hasEducations,
    bool? hasSkills,
  }) {
    if (p == null &&
        hasExperiences == null &&
        hasEducations == null &&
        hasSkills == null) {
      return 0;
    }
    return total -
        missing(
          p,
          hasExperiences: hasExperiences,
          hasEducations: hasEducations,
          hasSkills: hasSkills,
        ).length;
  }

  /// The items still empty, in [ProfileItem] order — what the checklist
  /// lists under the progress bar.
  static List<ProfileItem> missing(
    UserProfile? p, {
    bool? hasExperiences,
    bool? hasEducations,
    bool? hasSkills,
  }) {
    final done = {
      ProfileItem.name: p?.fullName?.isNotEmpty ?? false,
      ProfileItem.about: p?.bio?.isNotEmpty ?? false,
      ProfileItem.phone: p?.phone?.isNotEmpty ?? false,
      ProfileItem.email: p?.email?.isNotEmpty ?? false,
      ProfileItem.location: p?.locationText.isNotEmpty ?? false,
      ProfileItem.experience:
          hasExperiences ?? p?.experiences.isNotEmpty ?? false,
      ProfileItem.education: hasEducations ?? p?.educations.isNotEmpty ?? false,
      ProfileItem.skills: hasSkills ?? p?.skills.isNotEmpty ?? false,
    };
    return [
      for (final item in ProfileItem.values)
        if (done[item] != true) item,
    ];
  }

  static double ratio(UserProfile? p) => filled(p) / total;
}

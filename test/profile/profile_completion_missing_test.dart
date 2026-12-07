import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/profile/domain/profile_completion.dart';
import 'package:jobzone/features/profile/domain/user_profile.dart';

void main() {
  test('missing lists every empty item in checklist order', () {
    expect(ProfileCompletion.missing(null), ProfileItem.values);
  });

  test('missing and filled always add up to the total', () {
    const p = UserProfile(
      fullName: 'Aziz',
      phone: '+998901234567',
      city: 'Samarqand',
    );
    final missing = ProfileCompletion.missing(p, hasSkills: true);
    expect(missing, [
      ProfileItem.about,
      ProfileItem.email,
      ProfileItem.experience,
      ProfileItem.education,
    ]);
    expect(
      ProfileCompletion.filled(p, hasSkills: true) + missing.length,
      ProfileCompletion.total,
    );
  });
}

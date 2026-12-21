import 'package:flutter/material.dart';

import '../../../jobs/domain/job.dart';
import '../../../jobs/domain/job_language.dart';
import '../../../jobs/domain/screening_question.dart';

/// Editable values shared by all sections of one vacancy. This object lives
/// as long as the page, even when the list recycles a section off screen.
class JobPostFields {
  JobPostFields(this.initial);

  final Job? initial;
  late final title = TextEditingController(text: initial?.title);
  late final city = TextEditingController(text: initial?.city);
  late final min = TextEditingController(
    text: initial?.salaryMin?.toStringAsFixed(0),
  );
  late final max = TextEditingController(
    text: initial?.salaryMax?.toStringAsFixed(0),
  );
  late final skills = TextEditingController(text: initial?.skills.join(', '));
  late final description = TextEditingController(text: initial?.description);
  late final requirements = TextEditingController(text: initial?.requirements);
  late String? type = initial?.jobType;
  late String? level = initial?.experienceLevel;
  late String? model = initial?.workingModel;
  late String? payType = initial?.salaryPeriod;
  late String? payoutFreq = initial?.payoutFrequency;
  late String currency = initial?.currency ?? 'UZS';
  late String? categoryId = initial?.categoryId;
  late String? schedule = initial?.schedulePattern;
  late String? formalization = initial?.formalization;
  late bool nightShift = initial?.nightShift ?? false;
  late bool womenFriendly = initial?.womenFriendly ?? false;
  late bool salaryGross = initial?.salaryGross ?? true;
  late final Set<String> licenses = {...?initial?.driverLicenses};
  late List<JobLanguage> languages = [...?initial?.languages];
  late bool requireCoverLetter = initial?.requireCoverLetter ?? false;
  late bool disabilityFriendly = initial?.disabilityFriendly ?? false;
  late bool allowIncompleteResume = initial?.allowIncompleteResume ?? false;
  late bool showPhone = initial?.showPhoneOnListing ?? false;
  late final contactPhone = TextEditingController(text: initial?.contactPhone);
  late String? region = initial?.region;
  late String? district = initial?.district;
  late String preferredGender = initial?.preferredGender ?? 'any';
  late String? startAvailability = initial?.startAvailability;
  late String salaryDisplay = initial?.salaryDisplay ?? 'exact';
  // Left empty on a new vacancy. This used to default to '18' and was written
  // unconditionally, so every mobile posting carried an age floor the employer
  // never chose — on the same screen that warns them not to discriminate by
  // age. An empty field means "no limit", which is the honest default.
  late final ageMin = TextEditingController(text: initial?.ageMin?.toString());
  late final ageMax = TextEditingController(text: initial?.ageMax?.toString());
  late bool scheduleOn = initial?.publishAt != null;
  late DateTime? publishAt = initial?.publishAt;
  late final hours = TextEditingController(
    text: initial?.hoursPerDay?.toString(),
  );
  late final responsibilities = TextEditingController(
    text: initial?.responsibilities,
  );
  late final benefits = TextEditingController(text: initial?.benefits);
  late final address = TextEditingController(text: initial?.addressText);
  late double? lat = initial?.lat;
  late double? lng = initial?.lng;
  late List<ScreeningQuestion> questions = [...?initial?.screeningQuestions];
  late String educationRequired = initial?.educationRequired ?? 'none';
  late final workHours = TextEditingController(text: initial?.workHours);

  List<TextEditingController> get controllers => [
    title,
    city,
    min,
    max,
    skills,
    description,
    requirements,
    hours,
    responsibilities,
    benefits,
    address,
    contactPhone,
    ageMin,
    ageMax,
    workHours,
  ];

  void dispose() {
    for (final controller in controllers) {
      controller.dispose();
    }
  }

  List<String> get skillList => skills.text
      .split(',')
      .map((s) => s.trim())
      .where((s) => s.isNotEmpty)
      .toList();

  // Pasted values like "NaN" also parse as numbers in Dart. They cannot be
  // rounded for the preview or represented by the JSON payment API.
  static num? parseSalary(String? value) {
    final amount = num.tryParse(value?.trim() ?? '');
    return amount != null && amount.isFinite && amount >= 0 ? amount : null;
  }

  bool get hasValidSalary =>
      salaryDisplay != 'exact' ||
      (parseSalary(min.text) != null &&
          (max.text.trim().isEmpty || parseSalary(max.text) != null));

  /// Read all inputs once, before async payment checks. Rebuilding the editable
  /// values explicitly also lets an edit clear nullable fields such as district.
  Job snapshot({required String status, DateTime? publishAt}) => Job(
    id: initial?.id ?? '',
    title: title.text.trim(),
    companyId: initial?.companyId ?? '',
    companyName: initial?.companyName ?? '—',
    companyLogoUrl: initial?.companyLogoUrl,
    companyVerified: initial?.companyVerified ?? false,
    country: initial?.country,
    postedAt: initial?.postedAt,
    firstPublishedAt: initial?.firstPublishedAt,
    boostedUntil: initial?.boostedUntil,
    boostKind: initial?.boostKind,
    expiresAt: initial?.expiresAt,
    applicantsCount: initial?.applicantsCount ?? 0,
    categoryName: categoryId == initial?.categoryId
        ? initial?.categoryName
        : null,
    earlyAccessUntil: initial?.earlyAccessUntil,
    sourceName: initial?.sourceName,
    sourceUrl: initial?.sourceUrl,
    sourceContact: initial?.sourceContact,
    jobType: type,
    experienceLevel: level,
    workingModel: model,
    salaryMin: salaryDisplay == 'exact' ? parseSalary(min.text) : null,
    salaryMax: salaryDisplay == 'exact' ? parseSalary(max.text) : null,
    salaryDisplay: salaryDisplay,
    currency: currency,
    salaryPeriod: payType,
    payoutFrequency: payoutFreq,
    salaryGross: salaryGross,
    ageMin: int.tryParse(ageMin.text),
    ageMax: int.tryParse(ageMax.text),
    preferredGender: preferredGender,
    startAvailability: startAvailability,
    schedulePattern: schedule,
    hoursPerDay: num.tryParse(hours.text),
    nightShift: nightShift,
    formalization: formalization,
    womenFriendly: womenFriendly,
    disabilityFriendly: disabilityFriendly,
    driverLicenses: licenses.toList(),
    languages: List.of(languages),
    requireCoverLetter: requireCoverLetter,
    allowIncompleteResume: allowIncompleteResume,
    showPhoneOnListing: showPhone,
    contactPhone: contactPhone.text.trim(),
    region: region,
    district: district,
    city: district ?? city.text.trim(),
    lat: lat,
    lng: lng,
    addressText: address.text.trim(),
    categoryId: categoryId,
    skills: skillList,
    description: description.text.trim(),
    responsibilities: responsibilities.text.trim(),
    requirements: requirements.text.trim(),
    benefits: benefits.text.trim(),
    screeningQuestions: questions
        .where((q) => q.label.trim().isNotEmpty)
        .toList(),
    status: status,
    publishAt: publishAt,
    educationRequired: educationRequired,
    workHours: workHours.text.trim().isEmpty ? null : workHours.text.trim(),
  );
}

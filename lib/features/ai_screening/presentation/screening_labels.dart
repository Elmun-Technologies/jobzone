import '../../../localization/generated/app_localizations.dart';
import '../domain/ai_screening.dart';

/// Localized words for the AI screening screens. Same wording as the web's
/// `aiScreening` messages.

String screeningCandidateErrorLabel(
  AppLocalizations l,
  ScreeningCandidateError e,
) => switch (e) {
  ScreeningCandidateError.closed => l.aiScrErrorClosed,
  ScreeningCandidateError.expired => l.aiScrErrorExpired,
  ScreeningCandidateError.timeOver => l.aiScrErrorTimeOver,
  ScreeningCandidateError.unavailable => l.aiScrErrorUnavailable,
  ScreeningCandidateError.rateLimited => l.aiScrErrorRateLimited,
  ScreeningCandidateError.failed => l.aiScrErrorFailed,
};

String screeningEmployerErrorLabel(
  AppLocalizations l,
  ScreeningEmployerError e,
) => switch (e) {
  ScreeningEmployerError.locked => l.aiScrErrorLocked,
  ScreeningEmployerError.disabled => l.aiScrErrorDisabled,
  ScreeningEmployerError.insufficientFunds => l.aiScrPackNoFunds,
  ScreeningEmployerError.failed => l.aiScrErrorFailed,
};

/// Where a candidate's screening stands, as the employer reads it.
String screeningStatusLabel(AppLocalizations l, ScreeningStatus s) =>
    switch (s) {
      ScreeningStatus.invited => l.aiScrStatusInvited,
      ScreeningStatus.testing => l.aiScrStatusTesting,
      ScreeningStatus.interview => l.aiScrStatusInterview,
      ScreeningStatus.scoring => l.aiScrStatusScoring,
      ScreeningStatus.completed => l.aiScrStatusCompleted,
      ScreeningStatus.declined => l.aiScrStatusDeclined,
      ScreeningStatus.expired => l.aiScrStatusExpired,
    };

String recommendationLabel(AppLocalizations l, Recommendation r) => switch (r) {
  Recommendation.strong => l.aiScrRecStrong,
  Recommendation.consider => l.aiScrRecConsider,
  Recommendation.weak => l.aiScrRecWeak,
};

/// A flag's chip. Only called with a key from [kKnownScreeningFlags].
String screeningFlagLabel(AppLocalizations l, String flag) => switch (flag) {
  'no_interview_quota' => l.aiScrFlagNoInterviewQuota,
  'scoring_failed' => l.aiScrFlagScoringFailed,
  'evasive' => l.aiScrFlagEvasive,
  'inconsistent' => l.aiScrFlagInconsistent,
  'off_topic' => l.aiScrFlagOffTopic,
  'low_engagement' => l.aiScrFlagLowEngagement,
  'language_barrier' => l.aiScrFlagLanguageBarrier,
  'possibly_assisted' => l.aiScrFlagPossiblyAssisted,
  _ => flag,
};

/// A flag's sentence on the scorecard.
String screeningFlagDetail(AppLocalizations l, String flag) => switch (flag) {
  'no_interview_quota' => l.aiScrFlagLongNoInterviewQuota,
  'scoring_failed' => l.aiScrFlagLongScoringFailed,
  'evasive' => l.aiScrFlagLongEvasive,
  'inconsistent' => l.aiScrFlagLongInconsistent,
  'off_topic' => l.aiScrFlagLongOffTopic,
  'low_engagement' => l.aiScrFlagLongLowEngagement,
  'language_barrier' => l.aiScrFlagLongLanguageBarrier,
  'possibly_assisted' => l.aiScrFlagLongPossiblyAssisted,
  _ => flag,
};

/// 82.4 → "82": the scores are shown as whole points out of 100.
String scoreText(double? v) => v == null ? '–' : '${v.round()}';

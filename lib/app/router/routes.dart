/// Typed route paths + helpers. Prefer these over string literals when
/// navigating (`context.go(Routes.home)`, `context.push(Routes.jobDetails(id))`).
abstract final class Routes {
  // Pre-app
  static const splash = '/splash';
  static const welcome = '/welcome';
  static const onboarding = '/onboarding';

  /// First-run language picker (after onboarding, before welcome). Distinct
  /// from [accountLanguage], the in-app settings switcher.
  static const chooseLanguage = '/language';

  // Auth
  static const signIn = '/auth/sign-in';
  static const phoneSignIn = '/auth/phone';
  static const createAccount = '/auth/create-account';
  static const verifyCode = '/auth/verify-code';
  static const newPassword = '/auth/new-password';
  static const chooseRole = '/auth/choose-role';
  static const completeProfile = '/auth/complete-profile';

  // Preference setup
  static const setupJobType = '/setup/job-type';
  static const setupExperience = '/setup/experience';
  static const setupWorkingModel = '/setup/working-model';
  static const setupJobTitle = '/setup/job-title';

  // Permissions
  static const permLocation = '/permissions/location';
  static const permLocationManual = '/permissions/location-manual';
  static const permNotifications = '/permissions/notifications';

  // Shell tabs
  static const home = '/home';
  static const explore = '/explore';
  static const chat = '/chat';
  static const profile = '/profile';

  // Explore children
  static const search = '/explore/search';
  static const filter = '/explore/filter';

  // Jobs (static routes declared before the `:id` route to avoid capture)
  static const suggestedJobs = '/jobs/suggested';
  static const recentJobs = '/jobs/recent';
  static const bookmarks = '/bookmarks';

  /// Quick-find collection results (e.g. `/collection/part_time`).
  static String collection(String key) => '/collection/$key';

  /// Open jobs in a category (name is URL-encoded — may contain spaces/quotes).
  static String categoryResults(String name) =>
      '/category/${Uri.encodeComponent(name)}';
  static String jobDetails(String id) => '/jobs/$id';
  static String applyJob(String id) => '/jobs/$id/apply';
  static String applySuccess(String id) => '/jobs/$id/apply/success';

  // Companies
  static String companyDetails(String id) => '/companies/$id';
  static String companyIntroVideo(String id) => '/companies/$id/intro-video';
  static String companyGallery(String id) => '/companies/$id/gallery';
  static String writeCompanyReview(String companyId) =>
      '/companies/$companyId/review/new';

  // Chat
  static String chatDetail(String id) => '/chat/$id';

  // Misc
  static const notifications = '/notifications';

  // Profile (CV) subtree
  static const yourProfile = '/your-profile';
  static const profileContactInfo = '/profile/contact-info';
  static const profileAbout = '/profile/about';
  static const profileExperience = '/profile/experience';
  static const profileEducation = '/profile/education';
  static const profileProjects = '/profile/projects';
  static const profileCertifications = '/profile/certifications';
  static const profileVolunteer = '/profile/volunteer';
  static const profileAwards = '/profile/awards';
  static const profileSkills = '/profile/skills';
  static const profileResume = '/profile/resume';
  static const resumeHome = '/profile/resume-home';
  static const resumeAgent = '/profile/resume-agent';

  // Account subtree
  static const accountPersonalInfo = '/account/personal-info';
  static const accountAnalytics = '/account/analytics';
  static const accountApplications = '/account/my-applications';
  static String applicationStatus(String id) => '/account/my-applications/$id';

  /// The candidate's AI screening for one application (0121).
  static String applicationScreening(String id) =>
      '/account/my-applications/$id/screening';
  static const accountArchived = '/account/archived';
  static const accountSeekingStatus = '/account/seeking-status';
  static const savedSearches = '/account/saved-searches';
  static const subscriptions = '/account/subscriptions';
  static const accountSettings = '/account/settings';
  static const accountNotificationSettings = '/account/notification-settings';
  static const accountLanguage = '/account/language';
  static const accountPassword = '/account/password';
  static const accountHelp = '/account/help';
  static const accountPrivacy = '/account/privacy';
  static const accountInvite = '/account/invite';

  /// The Yolla Telegram channel network — reachable by both roles.
  static const telegramChannels = '/account/telegram';

  // Subscription plans (0109). One account is one role, so each side has its
  // own paths inside its own area (the guard keeps roles apart by prefix).
  static const plans = '/plans';
  static String planCheckout(String code) => '/plans/$code';
  static const myPlan = '/account/plan';
  static const resumeViews = '/account/resume-views';
  static const collections = '/account/collections';
  static const verification = '/account/verification';

  // ── Employer (Yolla Business / HR side) ────────────────────────────────
  // Create-company onboarding (the employer's "complete setup" step).
  static const employerOnboard = '/employer/onboarding';
  static String companyClaim(String id) =>
      Uri(path: employerOnboard, queryParameters: {'claim': id}).toString();

  // Employer shell tabs.
  static const employerDashboard = '/employer/dashboard';
  static const employerJobs = '/employer/jobs';
  static const employerApplicants = '/employer/applicants';
  static const employerChat = '/employer/chat';
  static const employerCompany = '/employer/company';

  // Employer detail routes (pushed above the shell).
  static const employerPostJob = '/employer/jobs/new';
  static String employerEditJob(String id) => '/employer/jobs/$id/edit';
  static String employerDuplicateJob(String id) =>
      '/employer/jobs/$id/duplicate';
  static String employerJobMatches(String id) => '/employer/jobs/$id/matches';
  static String employerJobApplicants(String id) =>
      '/employer/jobs/$id/applicants';
  static String employerJobApplicantsMap(String id) =>
      '/employer/jobs/$id/applicants/map';
  static const employerApplicantsMap = '/employer/applicants/map';

  /// A vacancy's AI screening: settings, quota and the ranking (0121).
  static String employerJobScreening(String jobId) =>
      '/employer/jobs/$jobId/screening';
  static String employerScreeningDetail(String jobId, String applicationId) =>
      '/employer/jobs/$jobId/screening/$applicationId';
  static String employerApplicant(String id) => '/employer/applicants/$id';
  static const employerCompanyEdit = '/employer/company/edit';
  static const employerCompanyPeople = '/employer/company/people';
  static const employerCompanyGallery = '/employer/company/gallery';
  static const employerPromotions = '/employer/promotions';
  static const employerWallet = '/employer/wallet';
  static const employerTiers = '/employer/tiers';
  static const employerPlans = '/employer/plans';
  static String employerPlanCheckout(String code) => '/employer/plans/$code';
  static const employerMyPlan = '/employer/plan';
  static const employerAnalytics = '/employer/analytics';
  static String checkout(String jobId, String code) =>
      '/employer/checkout/$jobId/$code';
}

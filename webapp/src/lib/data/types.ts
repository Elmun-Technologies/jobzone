import type { PayEstimate } from "@/lib/pay-estimate";

// Domain types for the public web surface, mapped from the Supabase `job_feed`
// view and `companies` / `job_categories` / `company_reviews` tables. Snake_case
// DB rows are converted to these camelCase shapes by the mappers in this folder.

export interface ScreeningQuestion {
  id: string;
  label: string;
  type: string; // "text" | "yesno" | "choice"
  required: boolean;
  /** Present for `choice` questions — the options the applicant picks from. */
  options?: string[];
}

/** A language requirement on a job: code ("uz"|"ru"|"en"|…) + CEFR level. */
export interface JobLanguage {
  code: string;
  level: string; // "a1"…"c2" | "native"
}

export interface Job {
  id: string;
  /** Lifecycle status. Everything read through `job_feed` is "open"; the
   * saved list (0080) also surfaces closed ones, marked rather than dropped. */
  status: string;
  title: string;
  description: string | null;
  responsibilities: string | null;
  requirements: string | null;
  benefits: string | null;
  companyId: string;
  companyName: string;
  companyLogoUrl: string | null;
  companyVerified: boolean;
  categoryName: string | null;
  jobType: string | null;
  experienceLevel: string | null;
  workingModel: string | null;
  /** Blue-collar work schedule: "6_1" | "5_2" | "4_4" | "2_2" | "custom". */
  schedulePattern: string | null;
  city: string | null;
  /** Public feed geography. Compact map projections can omit both fields. */
  region?: string | null;
  district?: string | null;
  country: string | null;
  location: string | null;
  mapPoint?: { lat: number; lng: number };
  lat: number | null;
  lng: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  /** Empty when the rate basis is unknown. */
  salaryPeriod: string;
  /** Whether the stated pay is gross (before tax) rather than net (take-home). */
  salaryGross: boolean;
  skills: string[];
  // Blue-collar posting depth (already flows through job_feed's j.*).
  nightShift: boolean;
  womenFriendly: boolean;
  disabilityFriendly: boolean;
  /** "employment_contract" | "gph" | "self_employed" | "none" | null. */
  formalization: string | null;
  /** "secondary" | "specialized_secondary" | "higher" | null ("none" → null). */
  educationRequired: string | null;
  /** Free-text work hours, e.g. "9:00–18:00". */
  workHours: string | null;
  driverLicenses: string[];
  languages: JobLanguage[];
  contactPhone: string | null;
  showPhoneOnListing: boolean;
  postedAt: string | null;
  expiresAt: string | null;
  boostActive: boolean;
  /** The listing tier — 'brand' (logo lights up) or 'premium' (whole listing
   * stands out) — or a legacy boost kind ('featured' | 'top'), or null. Drives
   * the tier visuals on cards and the map. */
  boostKind: string | null;
  /** How many seekers have applied (bumped by the applications trigger). Powers
   * the apply page's "N already applied" social proof. */
  applicantsCount: number;
  /** A cover letter is mandatory for this vacancy. */
  requireCoverLetter: boolean;
  screeningQuestions: ScreeningQuestion[];
  /** Set on a vacancy the platform imported from a public source (0110):
   * the source's name, the original post, and the employer's Telegram
   * contact when the post gave one. Such a vacancy takes no applications —
   * the page shows the source and the contact instead. */
  sourceName: string | null;
  sourceUrl: string | null;
  sourceContact: string | null;
  /** Premium vacancy in its subscribers-only window (0109): when it opens to
   * everyone. Null when there is no window (or subscriptions are off). */
  earlyAccessUntil: string | null;
  /** The market's usual pay, only for a vacancy that states none (0160). */
  payEstimate?: PayEstimate | null;
}

export interface Company {
  id: string;
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  about: string | null;
  industry: string | null;
  size: string | null;
  website: string | null;
  headquarters: string | null;
  isVerified: boolean;
  /** The card of an import channel, not of an employer (`import_is_source`,
   * 0128). Set only where the whole row is read (`getCompanyById`). */
  isImportSource?: boolean;
}

export interface CompanyWithJobs extends Company {
  /** Number of currently-open jobs at this company. */
  openJobs: number;
}

export interface JobCategory {
  id: string;
  slug: string;
  name: string;
  /** Banner photo the team set in the admin category CMS, when any. */
  bannerUrl?: string | null;
}

export interface CompanyReview {
  id: string;
  rating: number;
  body: string | null;
  createdAt: string | null;
}

export interface JobQuery {
  savedLists?: import("@/lib/saved-filters").ListFilters;
  salaryMax?: number;
  /** The dedicated daily-rate section; absent/false = non-daily. */
  daily?: boolean;
  q?: string;
  city?: string;
  /** Any of these exact `city` spellings (a landing page's town). */
  cities?: string[];
  /** One of the 14 regions (jobs.region), the filter panel's place. */
  region?: string;
  category?: string;
  jobType?: string;
  workingModel?: string;
  experienceLevel?: string;
  /** Minimum salary the seeker will accept, in [currency]. */
  salaryMin?: number;
  /** Currency the salaryMin is expressed in ("UZS" | "USD"). */
  currency?: string;
  /** Only jobs posted within the last N days. */
  postedWithin?: number;
  /** Blue-collar schedule pattern ("6_1" | "5_2" | "4_4" | "2_2" | "custom"). */
  schedule?: string;
  /** Only vacancies that state night shifts. */
  nightShift?: boolean;
  /** Only vacancies marked women-friendly. */
  womenFriendly?: boolean;
  /** Only vacancies marked suitable for people with disabilities. */
  disabilityFriendly?: boolean;
  /** Only official employment (an employment contract). */
  formal?: boolean;
  /** Only vacancies from verified companies. */
  verified?: boolean;
  /** Only vacancies that state a salary. */
  salaryShown?: boolean;
  /** Result ordering: "recent" (default) | "salary" | "nearest". */
  sort?: string;
  /** The seeker's home point (coarse), for radius and "nearest". */
  near?: { lat: number; lng: number };
  /** Only jobs within this many km of [near]. */
  radiusKm?: number;
  limit?: number;
  offset?: number;
}

/** Seeker work history entry (experiences table). */
export interface ApplicantExperience {
  title: string;
  companyName: string;
  startYear: number | null;
  endYear: number | null;
  isCurrent: boolean;
  description: string;
}

/** Seeker education entry (educations table). */
export interface ApplicantEducation {
  school: string;
  degree: string;
  field: string;
  startYear: number | null;
  endYear: number | null;
  isCurrent: boolean;
}

/** Seeker certification entry (certifications table). */
export interface ApplicantCertificate {
  name: string;
  issuer: string;
  issuedYear: number | null;
  expiryYear: number | null;
  fileUrl: string;
}

/** The full seeker résumé (CV) for the employer view. */
export interface ApplicantResume {
  summary: string;
  summaryAiGenerated: boolean;
  languages: Record<string, string>;
  experienceLevel: string;
  desiredPayMin: number | null;
  desiredPayCurrency: string;
  experiences: ApplicantExperience[];
  educations: ApplicantEducation[];
  certificates: ApplicantCertificate[];
  skills: string[];
}

import type { JobInvite } from "@/lib/job-invite";
import type { StashedQuestion } from "./screening-editor";

// Where an in-progress vacancy is parked while a guest signs in — and/or a
// brand-new employer creates their company — at publish-time.
export const STASH_KEY = "yolla-post-job-draft";

export function stashDraft(draft: JobDraft): void {
  sessionStorage.setItem(STASH_KEY, JSON.stringify(draft));
}

export interface JobDraft {
  title: string;
  aiNotes: string;
  description: string;
  requirements: string;
  responsibilities: string;
  benefits: string;
  categoryId: string;
  salaryMin: string;
  shiftStart?: string;
  shiftEnd?: string;
  shiftPlaces?: string;
  shiftPayAt?: string;
  guaranteed?: boolean;
  salaryMax: string;
  currency: string;
  salaryPeriod: string;
  /** "1" = before tax, "0" = take-home. See the control in sectionSalary. */
  salaryGross: string;
  city: string;
  addressText: string;
  lat: number | null;
  lng: number | null;
  jobType: string;
  workingModel: string;
  experienceLevel: string;
  schedulePattern: string;
  nightShift: boolean;
  contactPhone: string;
  showPhone: boolean;
  requireCoverLetter: boolean;
  womenFriendly: boolean;
  disabilityFriendly: boolean;
  screeningQuestions: StashedQuestion[];
}

export function draftFromFormData(data: FormData): JobDraft {
  const str = (k: string) => (data.get(k) ?? "").toString();
  const bool = (k: string) => data.get(k) === "1";
  const num = (k: string) => {
    const v = str(k);
    return v ? Number(v) : null;
  };
  let screeningQuestions: StashedQuestion[] = [];
  try {
    screeningQuestions = JSON.parse(str("screeningQuestions") || "[]");
  } catch {
    screeningQuestions = [];
  }
  return {
    title: str("title"),
    aiNotes: str("aiNotes"),
    description: str("description"),
    requirements: str("requirements"),
    responsibilities: str("responsibilities"),
    benefits: str("benefits"),
    categoryId: str("categoryId"),
    salaryMin: str("salaryMin"),
    shiftStart: str("shiftStart"),
    shiftEnd: str("shiftEnd"),
    shiftPlaces: str("shiftPlaces"),
    shiftPayAt: str("shiftPayAt"),
    guaranteed: bool("guaranteed"),
    salaryMax: str("salaryMax"),
    currency: str("currency") || "UZS",
    salaryPeriod: str("salaryPeriod") || "month",
    salaryGross: str("salaryGross") || "0",
    city: str("city"),
    addressText: str("addressText"),
    lat: num("lat"),
    lng: num("lng"),
    jobType: str("jobType"),
    workingModel: str("workingModel"),
    experienceLevel: str("experienceLevel"),
    schedulePattern: str("schedulePattern"),
    nightShift: bool("nightShift"),
    contactPhone: str("contactPhone"),
    showPhone: bool("showPhone"),
    requireCoverLetter: bool("requireCoverLetter"),
    womenFriendly: bool("womenFriendly"),
    disabilityFriendly: bool("disabilityFriendly"),
    screeningQuestions,
  };
}

/** A vacancy invite link (admin → "Vakansiya havolasi") → a form draft. */
export function draftFromInvite(invite: JobInvite): JobDraft {
  return {
    title: invite.title,
    aiNotes: "",
    description: invite.description ?? "",
    requirements: invite.requirements ?? "",
    responsibilities: "",
    benefits: "",
    categoryId: invite.categoryId ?? "",
    salaryMin: invite.salaryMin ?? "",
    salaryMax: invite.salaryMax ?? "",
    currency: "UZS",
    salaryPeriod: invite.salaryPeriod ?? "month",
    salaryGross: "0",
    city: invite.city ?? "",
    addressText: invite.addressText ?? "",
    lat: null,
    lng: null,
    jobType: invite.jobType ?? "full_time",
    workingModel: "onsite",
    experienceLevel: "",
    schedulePattern: invite.schedulePattern ?? "",
    nightShift: invite.nightShift ?? false,
    contactPhone: invite.contactPhone ?? "",
    showPhone: Boolean(invite.contactPhone),
    requireCoverLetter: false,
    womenFriendly: false,
    disabilityFriendly: false,
    screeningQuestions: [],
  };
}

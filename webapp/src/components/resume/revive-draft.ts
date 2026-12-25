import {
  EMPTY_RESUME,
  type CertificateEntry,
  type EducationEntry,
  type ExperienceEntry,
  type ResumeDraft,
} from "@/lib/data/resume-draft";

export const MAX_POSITIONS = 3;

export const EXP_LEVELS = ["none", "under_1", "1_3", "3_5", "5_plus"] as const;
export const VALID_EXP_SET = new Set<string>(EXP_LEVELS);

function parseYear(v: unknown): number | null {
  if (typeof v === "number" && Number.isInteger(v) && v >= 1900 && v <= 2100) {
    return v;
  }
  if (typeof v === "string" && v.trim() !== "") {
    const m = /^(\d{4})/.exec(v.trim());
    if (m) {
      const y = Number(m[1]);
      return y >= 1900 && y <= 2100 ? y : null;
    }
  }
  return null;
}

export function reviveDraft(d: Record<string, unknown>): ResumeDraft {
  const positions = Array.isArray(d.positions)
    ? d.positions
        .filter((p): p is string => typeof p === "string")
        .slice(0, MAX_POSITIONS)
    : [];

  const expLevel =
    typeof d.experienceLevel === "string" &&
    VALID_EXP_SET.has(d.experienceLevel)
      ? d.experienceLevel
      : "";

  const educations: EducationEntry[] = (
    Array.isArray(d.educations) ? d.educations : []
  ).map((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    return {
      id: typeof e.id === "string" && e.id ? e.id : undefined,
      institution: typeof e.institution === "string" ? e.institution : "",
      degree: typeof e.degree === "string" ? e.degree : "",
      field: typeof e.field === "string" ? e.field : "",
      startYear: parseYear(e.startYear),
      endYear: parseYear(e.endYear),
      current: e.current === true,
    };
  });

  const experiences: ExperienceEntry[] = (
    Array.isArray(d.experiences) ? d.experiences : []
  ).map((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    return {
      id: typeof e.id === "string" && e.id ? e.id : undefined,
      title: typeof e.title === "string" ? e.title : "",
      companyName: typeof e.companyName === "string" ? e.companyName : "",
      description: typeof e.description === "string" ? e.description : "",
      startYear: parseYear(e.startYear),
      startMonth:
        typeof e.startMonth === "number" &&
        e.startMonth >= 1 &&
        e.startMonth <= 12
          ? e.startMonth
          : null,
      endYear: parseYear(e.endYear),
      endMonth:
        typeof e.endMonth === "number" && e.endMonth >= 1 && e.endMonth <= 12
          ? e.endMonth
          : null,
      current: e.current === true,
    };
  });

  const certificates: CertificateEntry[] = (
    Array.isArray(d.certificates) ? d.certificates : []
  ).map((raw) => {
    const cert = (raw ?? {}) as Record<string, unknown>;
    return {
      id: typeof cert.id === "string" && cert.id ? cert.id : undefined,
      name: typeof cert.name === "string" ? cert.name : "",
      organization:
        typeof cert.organization === "string" ? cert.organization : "",
      issuedYear: parseYear(cert.issuedYear ?? cert.issueDate),
      expiryYear: parseYear(cert.expiryYear),
    };
  });

  const languages =
    d.languages &&
    typeof d.languages === "object" &&
    !Array.isArray(d.languages)
      ? Object.fromEntries(
          Object.entries(d.languages as Record<string, unknown>).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        )
      : {};

  return {
    ...EMPTY_RESUME,
    positions,
    fullName: typeof d.fullName === "string" ? d.fullName : "",
    region: typeof d.region === "string" && d.region ? d.region : null,
    city: typeof d.city === "string" && d.city ? d.city : null,
    experienceLevel: expLevel,
    phone: typeof d.phone === "string" ? d.phone : "",
    expectedSalary:
      typeof d.expectedSalary === "string" ? d.expectedSalary : "",
    currency: d.currency === "USD" ? "USD" : "UZS",
    summary: typeof d.summary === "string" ? d.summary : "",
    summaryAiGenerated: d.summaryAiGenerated === true,
    languages,
    educations,
    experiences,
    certificates,
    skills: Array.isArray(d.skills)
      ? d.skills
          .filter((s): s is string => typeof s === "string")
          .slice(0, 50)
      : undefined,
    resumeExists: d.resumeExists === true,
  };
}

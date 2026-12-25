import { maskPrivateText } from "../_shared/ai-privacy.ts";

export { validResumeFile } from "../_shared/resume-file.ts";

function text(value: unknown, max = 120) {
  if (typeof value !== "string") return undefined;
  const clean = maskPrivateText(value.slice(0, 2000))
    .replace(/\[(?:contact|number|id|email|link)\]/g, "").trim();
  return clean.slice(0, max) || undefined;
}

function year(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) &&
      value >= 1900 && value <= new Date().getFullYear() + 10
    ? value : undefined;
}

function entries(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).filter((x) => x && typeof x === "object" && !Array.isArray(x));
}

/** Same allowlist as Flutter's review screen. Drop extra model-generated keys. */
export function reviewFields(raw: Record<string, unknown>) {
  return {
    fullName: text(raw.fullName),
    headline: text(raw.headline),
    bio: text(raw.bio, 800),
    skills: Array.isArray(raw.skills)
      ? raw.skills.slice(0, 50).map((skill) => text(skill, 80)).filter(Boolean)
      : [],
    experiences: entries(raw.experiences).map((e) => ({
      title: text(e.title),
      companyName: text(e.companyName),
      startYear: year(e.startYear),
      endYear: year(e.endYear),
      isCurrent: e.isCurrent === true,
      description: text(e.description, 800),
    })).filter((e) => e.title),
    educations: entries(raw.educations).map((e) => ({
      school: text(e.school),
      degree: text(e.degree),
      field: text(e.field),
      startYear: year(e.startYear),
      endYear: year(e.endYear),
    })).filter((e) => e.school),
  };
}

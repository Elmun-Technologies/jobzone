import { coarse, encodePoint, parsePoint } from "./commute";
const keys = [
  "region",
  "category",
  "jobType",
  "workingModel",
  "experienceLevel",
  "schedule",
  "night",
  "women",
  "disability",
  "formal",
  "verified",
  "salaryShown",
  "salaryMin",
  "salaryMax",
  "currency",
  "postedWithin",
  "sort",
  "view",
  "near",
  "r",
] as const;
export function savedFilters(raw: Record<string, unknown>) {
  const fields: Record<string, string> = {};
  for (const key of keys) {
    const v = raw[key];
    if (typeof v !== "string" || !v.trim()) continue;
    if (key === "near") {
      const point = parsePoint(v);
      if (point) fields.near = encodePoint(coarse(point));
    } else fields[key] = v.trim();
  }
  for (const [key, value] of Object.entries(listFilters(raw)))
    fields[key] = JSON.stringify(value);
  return fields;
}
export function hasFacet(filters: Record<string, string>) {
  return Object.keys(filters).some(
    (k) => !["sort", "currency", "view", "near"].includes(k),
  );
}

const lists = [
  "jobTypes",
  "experienceLevels",
  "workingModels",
  "schedulePatterns",
  "formalizations",
  "driverLicenses",
  "titles",
  "salaryPeriods",
] as const;
export type ListFilters = Partial<Record<(typeof lists)[number], string[]>>;
export function listFilters(raw: Record<string, unknown>): ListFilters {
  const result: ListFilters = {};
  for (const k of lists) {
    let v = raw[k];
    if (typeof v === "string" && v.length < 4096)
      try {
        v = JSON.parse(v);
      } catch {
        continue;
      }
    if (
      Array.isArray(v) &&
      v.length > 0 &&
      v.length <= 40 &&
      v.every((a) => typeof a === "string" && a.length <= 120 && a.trim())
    )
      result[k] = v;
  }
  return result;
}

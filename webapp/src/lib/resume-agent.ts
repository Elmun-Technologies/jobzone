import { EXP_LEVELS } from "@/components/resume/revive-draft";
import type { ExperienceEntry, ResumeDraft } from "@/lib/data/resume-draft";

/**
 * The page's side of the résumé agent (edge function `resume-agent`): what is
 * sent, and how a step's answer goes back into the draft. Name, phone and
 * place never leave the page.
 */
export const MAX_AGENT_QUESTIONS = 8;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export interface AgentMessage {
  role: "agent" | "person";
  text: string;
}
export const AGENT_ERRORS = [
  "unsupported_type",
  "file_too_large",
  "limit",
  "unavailable",
  "failed",
] as const;
export type AgentError = (typeof AGENT_ERRORS)[number];

export interface AgentReply {
  draft: ResumeDraft;
  question: string;
  options: string[];
  done: boolean;
}

/** `?start=` of /resumes/new: the way a guest chose before signing in. */
export function resumeStart(raw: unknown): "chat" | "file" | null {
  return raw === "chat" || raw === "file" ? raw : null;
}

const named = {
  experiences: (d: ResumeDraft) => d.experiences.filter((e) => e.title.trim()),
  educations: (d: ResumeDraft) =>
    d.educations.filter((e) => e.institution.trim()),
  certificates: (d: ResumeDraft) => d.certificates.filter((c) => c.name.trim()),
};

export function toAgentDraft(d: ResumeDraft) {
  return {
    positions: d.positions.filter((p) => p.trim()),
    experienceLevel: d.experienceLevel,
    summary: d.summary,
    skills: d.skills ?? [],
    experiences: named.experiences(d),
    educations: named.educations(d),
    certificates: named.certificates(d),
    languages: d.languages,
    // The agent speaks in soʻm; an amount in dollars stays the form's.
    expectedSalary: d.currency === "USD" ? "" : d.expectedSalary,
  };
}

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : null);

/** An entry keeps its id and what the agent does not handle: the agent returns
 * the entries it was given first and in order, new ones after them. */
function withBase<T extends object>(base: T[], next: T[]): T[] {
  return next.map((e, i) => (i < base.length ? { ...base[i], ...e } : e));
}

export function fromAgentReply(d: ResumeDraft, raw: Row): AgentReply | null {
  const r = raw.draft as Row | undefined;
  if (raw.available !== true || !r || typeof r !== "object") return null;
  const level = text(r.experienceLevel);
  const summary = text(r.summary);
  const pay = num(r.expectedSalary);
  const positions = rows(r.positions).map(text).filter(Boolean).slice(0, 3);
  return {
    draft: {
      ...d,
      positions: positions.length ? positions : d.positions,
      fullName: d.fullName.trim() || text(raw.fullName),
      experienceLevel: (EXP_LEVELS as readonly string[]).includes(level)
        ? level
        : d.experienceLevel,
      summary,
      summaryAiGenerated:
        summary !== "" && (d.summaryAiGenerated || summary !== d.summary),
      skills: rows(r.skills).map(text).filter(Boolean),
      experiences: withBase(
        named.experiences(d),
        rows(r.experiences).map((e) => ({
          title: text(e.title),
          companyName: text(e.companyName),
          description: text(e.description),
          startYear: num(e.startYear),
          startMonth: num(e.startMonth),
          endYear: num(e.endYear),
          endMonth: num(e.endMonth),
          current: e.current === true,
        })),
      ),
      educations: withBase(
        named.educations(d),
        rows(r.educations).map((e) => ({
          institution: text(e.institution),
          degree: text(e.degree),
          field: text(e.field),
          startYear: num(e.startYear),
          endYear: num(e.endYear),
          current: e.current === true,
        })),
      ),
      certificates: withBase(
        named.certificates(d),
        rows(r.certificates).map((c, i) => ({
          name: text(c.name),
          organization: text(c.organization),
          issuedYear: num(c.issuedYear),
          expiryYear: named.certificates(d)[i]?.expiryYear ?? null,
        })),
      ),
      languages:
        r.languages && typeof r.languages === "object"
          ? (r.languages as Record<string, string>)
          : d.languages,
      expectedSalary:
        pay !== null && d.currency !== "USD" ? String(pay) : d.expectedSalary,
    },
    question: text(raw.question),
    options: rows(raw.options).map(text).filter(Boolean).slice(0, 4),
    done: raw.done === true,
  };
}

/** Months of work across all entries, overlaps counted once; null when no
 * entry says when it began. An entry without months counts whole years. */
export function workedMonths(
  entries: ExperienceEntry[],
  now = new Date(),
): number | null {
  const today = now.getFullYear() * 12 + now.getMonth() + 1;
  const spans = entries
    .filter((e) => e.startYear && (e.current || e.endYear))
    .map((e): [number, number] => [
      e.startYear! * 12 + (e.startMonth ?? 1) - 1,
      e.current
        ? today
        : e.endYear! * 12 +
          (e.endMonth ?? (e.startMonth || e.endYear === e.startYear ? 12 : 0)),
    ])
    .map(([a, b]): [number, number] => [a, Math.min(b, today)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  if (spans.length === 0) return null;
  let total = 0;
  let end = 0;
  for (const [a, b] of spans) {
    total += Math.max(0, b - Math.max(a, end));
    end = Math.max(end, b);
  }
  return total;
}

export const RESUME_TIPS = [
  "work",
  "duties",
  "figures",
  "skills",
  "summary",
  "languages",
  "certs",
  "pay",
] as const;
export type ResumeTip = (typeof RESUME_TIPS)[number];

/** What would make this résumé stronger, most useful first. */
export function resumeTips(d: ResumeDraft): ResumeTip[] {
  const work = named.experiences(d);
  const about = work.map((e) => e.description).join(" ");
  const missing: Record<ResumeTip, boolean> = {
    work: work.length === 0 && d.experienceLevel !== "none",
    duties: work.some((e) => e.description.trim().length < 30),
    figures: work.length > 0 && !/\d/.test(about),
    skills: d.skills !== undefined && d.skills.length < 4,
    summary: d.summary.trim().length < 40,
    languages: Object.keys(d.languages).length === 0,
    certs: named.certificates(d).length === 0,
    pay: d.expectedSalary.trim() === "",
  };
  return RESUME_TIPS.filter((t) => missing[t]);
}

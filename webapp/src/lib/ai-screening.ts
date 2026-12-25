/**
 * AI screening (0121, 0123, 0125): pure readers of the RPC answers and the
 * rules the pages share. The candidate takes a test and an interview; the
 * employer sees a ranking. Nothing here decides anything: the numbers come
 * from the database, and the candidate's reader has no score to read.
 *
 * Named `ai-screening` because `screening` already means the employer's own
 * yes/no questions on the apply form (`screening-answer.ts`).
 */

export const SCREENING_STATUSES = [
  "invited",
  "testing",
  "interview",
  "scoring",
  "completed",
  "declined",
  "expired",
] as const;

export type ScreeningStatus = (typeof SCREENING_STATUSES)[number];

export function readScreeningStatus(v: unknown): ScreeningStatus {
  return (SCREENING_STATUSES as readonly string[]).includes(v as string)
    ? (v as ScreeningStatus)
    : "expired";
}

/** Statuses in which the candidate still has something to do. */
const CANDIDATE_OPEN: ReadonlySet<ScreeningStatus> = new Set([
  "invited",
  "testing",
  "interview",
]);

export type ScreeningLang = "uz" | "ru";

/** The interview runs in Uzbek or Russian; an English reader starts in Uzbek. */
export function screeningLangFor(locale: string): ScreeningLang {
  return locale === "ru" ? "ru" : "uz";
}

export interface TranscriptTurn {
  role: "agent" | "candidate";
  text: string;
}

function readTranscript(v: unknown): TranscriptTurn[] {
  if (!Array.isArray(v)) return [];
  const out: TranscriptTurn[] = [];
  for (const t of v) {
    const r = t as Record<string, unknown> | null;
    const text = typeof r?.text === "string" ? r.text : "";
    if (!text) continue;
    out.push({ role: r?.role === "candidate" ? "candidate" : "agent", text });
  }
  return out;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

// ── The candidate ──────────────────────────────────────────────────────────

export interface TestQuestion {
  prompt: string;
  options: string[];
}

export interface MyScreening {
  status: ScreeningStatus;
  lang: ScreeningLang;
  jobId: string;
  jobTitle: string;
  companyName: string;
  expiresAt: string | null;
  testMinutes: number;
  testSize: number;
  /** Only while the test runs. */
  test: { deadline: string | null; questions: TestQuestion[] } | null;
  transcript: TranscriptTurn[];
}

/** `my_screening(application)`; null when there is nothing to read. */
export function readMyScreening(data: unknown): MyScreening | null {
  const r = (Array.isArray(data) ? data[0] : data) as
    Record<string, unknown> | null | undefined;
  if (!r || typeof r !== "object" || !r.status) return null;
  const test = r.test as Record<string, unknown> | null | undefined;
  return {
    status: readScreeningStatus(r.status),
    lang: r.lang === "ru" ? "ru" : "uz",
    jobId: str(r.job_id),
    jobTitle: str(r.job_title),
    companyName: str(r.company_name),
    expiresAt: str(r.expires_at) || null,
    testMinutes: numOrNull(r.test_minutes) ?? 0,
    testSize: numOrNull(r.test_size) ?? 0,
    test:
      test && typeof test === "object"
        ? {
            deadline: str(test.deadline) || null,
            questions: (Array.isArray(test.items) ? test.items : []).map(
              (i) => {
                const q = i as Record<string, unknown>;
                return { prompt: str(q.prompt), options: strings(q.options) };
              },
            ),
          }
        : null,
    transcript: readTranscript(r.transcript),
  };
}

/** `my_screenings()`: application → where its screening stands. */
export function readMyScreenings(data: unknown): Map<string, ScreeningStatus> {
  const out = new Map<string, ScreeningStatus>();
  for (const row of Array.isArray(data) ? data : []) {
    const r = row as Record<string, unknown>;
    const id = str(r.application_id);
    if (id) out.set(id, readScreeningStatus(r.status));
  }
  return out;
}

/** Whether the applications list should ask the candidate to go on. */
export function screeningNeedsCandidate(
  status: ScreeningStatus | undefined,
): boolean {
  return status !== undefined && CANDIDATE_OPEN.has(status);
}

/** Whole seconds left until `deadline` (never negative; 0 when unknown). */
export function secondsLeft(deadline: string | null, now: number): number {
  if (!deadline) return 0;
  const t = Date.parse(deadline);
  return Number.isFinite(t) ? Math.max(Math.ceil((t - now) / 1000), 0) : 0;
}

/** 754 → "12:34". */
export function clock(seconds: number): string {
  const s = Math.max(Math.floor(seconds), 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The answers as the database wants them: one option index per question,
 * −1 for a question left open (it can never equal the key, so it is wrong).
 */
export function testAnswers(
  count: number,
  chosen: Readonly<Record<number, number>>,
): number[] {
  return Array.from({ length: count }, (_, i) =>
    Number.isInteger(chosen[i]) && chosen[i] >= 0 ? chosen[i] : -1,
  );
}

// ── The employer ───────────────────────────────────────────────────────────

export type Recommendation = "strong" | "consider" | "weak";

function readRecommendation(v: unknown): Recommendation | null {
  return v === "strong" || v === "consider" || v === "weak" ? v : null;
}

export interface Competency {
  key: string;
  /** {uz, ru, en}: the track's own wording. */
  name: Record<string, string>;
  weight: number;
  /** hard = the trade itself, soft = how the person works; null = not said. */
  kind: "hard" | "soft" | null;
}

export interface ScreeningTrack {
  code: string;
  categorySlugs: string[];
  name: Record<string, string>;
  competencies: Competency[];
  testSize: number;
  testMinutes: number;
}

function names(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === "string" && x) out[k] = x;
    }
  }
  return out;
}

/** A track's or competency's name in the reader's language (uz as fallback). */
export function localName(
  name: Record<string, string>,
  locale: string,
  fallback = "",
): string {
  return name[locale] || name.uz || name.en || fallback;
}

function readKind(v: unknown): Competency["kind"] {
  return v === "hard" || v === "soft" ? v : null;
}

/** `screening_tracks_public()`. */
export function readTracks(data: unknown): ScreeningTrack[] {
  return (Array.isArray(data) ? data : [])
    .map((row) => {
      const r = row as Record<string, unknown>;
      return {
        code: str(r.code),
        categorySlugs: strings(r.category_slugs),
        name: names(r.name),
        competencies: (Array.isArray(r.competencies) ? r.competencies : []).map(
          (c) => {
            const x = c as Record<string, unknown>;
            return {
              key: str(x.key),
              name: names(x.name),
              weight: numOrNull(x.weight) ?? 1,
              kind: readKind(x.kind),
            };
          },
        ),
        testSize: numOrNull(r.test_size) ?? 0,
        testMinutes: numOrNull(r.test_minutes) ?? 0,
      };
    })
    .filter((t) => t.code);
}

/** The track a vacancy's category suggests, else the general one (0155), else
 * the first. */
export function suggestedTrack(
  tracks: readonly ScreeningTrack[],
  categorySlug: string | null,
): string {
  const hit = categorySlug
    ? tracks.find((t) => t.categorySlugs.includes(categorySlug))
    : undefined;
  return (
    (hit ?? tracks.find((t) => t.code === "general") ?? tracks[0])?.code ?? ""
  );
}

export interface ScreeningPack {
  size: number;
  priceUzs: number;
}

export interface ScreeningQuota {
  enabled: boolean;
  /** Interviews the plan gives a month; null = no limit. */
  monthlyLimit: number | null;
  used: number;
  packBalance: number;
  packs: ScreeningPack[];
}

/** `my_screening_quota()`. */
export function readQuota(data: unknown): ScreeningQuota {
  const r = ((Array.isArray(data) ? data[0] : data) ?? {}) as Record<
    string,
    unknown
  >;
  const packs: ScreeningPack[] = [];
  if (r.packs && typeof r.packs === "object") {
    for (const [k, v] of Object.entries(r.packs as Record<string, unknown>)) {
      const size = Number(k);
      const priceUzs = Number(v);
      if (Number.isInteger(size) && size > 0 && priceUzs > 0) {
        packs.push({ size, priceUzs });
      }
    }
  }
  packs.sort((a, b) => a.size - b.size);
  const limit = numOrNull(r.monthly_limit);
  return {
    enabled: r.enabled === true,
    monthlyLimit: limit === null || limit < 0 ? null : limit,
    used: numOrNull(r.used) ?? 0,
    packBalance: numOrNull(r.pack_balance) ?? 0,
    packs,
  };
}

/** Interviews that can still be paid for (null = no limit). */
export function interviewsLeft(q: ScreeningQuota): number | null {
  if (q.monthlyLimit === null) return null;
  return Math.max(q.monthlyLimit - q.used, 0) + Math.max(q.packBalance, 0);
}

export interface JobScreeningConfig {
  trackCode: string;
  enabled: boolean;
  shortlistSize: number;
}

/** `job_screening_config(job)`; null when the vacancy never had it. */
export function readConfig(data: unknown): JobScreeningConfig | null {
  const r = (Array.isArray(data) ? data[0] : data) as
    Record<string, unknown> | null | undefined;
  if (!r || !r.track_code) return null;
  return {
    trackCode: str(r.track_code),
    enabled: r.enabled === true,
    shortlistSize: numOrNull(r.shortlist_size) ?? 5,
  };
}

export interface CompetencyScore {
  key: string;
  /** 1–5. */
  score: number;
  evidence: string;
}

function readScores(v: unknown): CompetencyScore[] {
  if (!v || typeof v !== "object") return [];
  const out: CompetencyScore[] = [];
  for (const [key, x] of Object.entries(v as Record<string, unknown>)) {
    const r = x as Record<string, unknown> | null;
    const score = numOrNull(r?.score);
    if (score !== null) out.push({ key, score, evidence: str(r?.evidence) });
  }
  return out;
}

export interface ScreeningResult {
  applicationId: string;
  applicantId: string;
  fullName: string;
  status: ScreeningStatus;
  testScore: number | null;
  interviewScore: number | null;
  overall: number | null;
  recommendation: Recommendation | null;
  summary: string;
  scores: CompetencyScore[];
  flags: string[];
  rank: number | null;
  shortlisted: boolean;
}

/** `job_screening_results(job)`, in the database's order (ranked first). */
export function readResults(data: unknown): ScreeningResult[] {
  return (Array.isArray(data) ? data : []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      applicationId: str(r.application_id),
      applicantId: str(r.applicant_id),
      fullName: str(r.full_name).trim(),
      status: readScreeningStatus(r.status),
      testScore: numOrNull(r.test_score),
      interviewScore: numOrNull(r.interview_score),
      overall: numOrNull(r.overall),
      recommendation: readRecommendation(r.recommendation),
      summary: str(r.summary),
      scores: readScores(r.scores),
      flags: strings(r.flags),
      rank: numOrNull(r.rank),
      shortlisted: r.shortlisted === true,
    };
  });
}

/** How a vacancy's candidates split, for the line above the ranking. */
export function resultCounts(rows: readonly ScreeningResult[]): {
  completed: number;
  inProgress: number;
  notTaken: number;
} {
  let completed = 0;
  let inProgress = 0;
  let notTaken = 0;
  for (const r of rows) {
    if (r.status === "completed") completed++;
    else if (r.status === "declined" || r.status === "expired") notTaken++;
    else inProgress++;
  }
  return { completed, inProgress, notTaken };
}

export interface TestAnswer {
  prompt: string;
  options: string[];
  competency: string;
  correct: number | null;
  answer: number | null;
}

export const FIT_TYPES = [
  "skill",
  "license",
  "language",
  "night_shift",
  "schedule",
] as const;
export const FIT_ANSWERS = ["yes", "partly", "no", "unknown"] as const;

/** One thing the vacancy requires and whether the candidate meets it. */
export interface FitItem {
  type: (typeof FIT_TYPES)[number];
  value: string;
  met: (typeof FIT_ANSWERS)[number];
  evidence: string;
}

function readFit(v: unknown): FitItem[] {
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const type = FIT_TYPES.find((t) => t === r.type);
    const met = FIT_ANSWERS.find((m) => m === r.met) ?? "unknown";
    return type
      ? [{ type, value: str(r.value), met, evidence: str(r.evidence) }]
      : [];
  });
}

/** The hard and soft halves of the interview, each 0–100 like the interview
 * score itself (weighted 1–5); null where nothing of the kind was scored. */
export function skillScores(
  scores: readonly CompetencyScore[],
  competencies: readonly Competency[],
): { hard: number | null; soft: number | null } {
  const half = (kind: "hard" | "soft") => {
    let sum = 0;
    let weights = 0;
    for (const c of competencies) {
      const s = c.kind === kind && scores.find((x) => x.key === c.key);
      if (!s) continue;
      sum += c.weight * s.score;
      weights += c.weight;
    }
    return weights > 0 ? Math.round((100 * (sum / weights - 1)) / 4) : null;
  };
  return { hard: half("hard"), soft: half("soft") };
}

/** The test's reasoning questions (0155); null when it had none. */
export function reasoningResult(
  test: readonly TestAnswer[],
): { right: number; total: number } | null {
  const items = test.filter((q) => q.competency === "reasoning");
  return items.length > 0
    ? {
        right: items.filter((q) => q.answer !== null && q.answer === q.correct)
          .length,
        total: items.length,
      }
    : null;
}

export interface ScreeningDetail {
  trackCode: string;
  fit: FitItem[];
  status: ScreeningStatus;
  lang: ScreeningLang;
  test: TestAnswer[];
  testScore: number | null;
  transcript: TranscriptTurn[];
  scores: CompetencyScore[];
  interviewScore: number | null;
  overall: number | null;
  recommendation: Recommendation | null;
  summary: string;
  flags: string[];
}

/** `screening_detail(application)`. */
export function readDetail(data: unknown): ScreeningDetail | null {
  const r = (Array.isArray(data) ? data[0] : data) as
    Record<string, unknown> | null | undefined;
  if (!r || typeof r !== "object" || !r.status) return null;
  return {
    status: readScreeningStatus(r.status),
    lang: r.lang === "ru" ? "ru" : "uz",
    trackCode: str(r.track),
    fit: readFit(r.fit),
    test: (Array.isArray(r.test) ? r.test : []).map((i) => {
      const q = i as Record<string, unknown>;
      return {
        prompt: str(q.prompt),
        options: strings(q.options),
        competency: str(q.competency),
        correct: numOrNull(q.correct),
        answer: numOrNull(q.answer),
      };
    }),
    testScore: numOrNull(r.test_score),
    transcript: readTranscript(r.transcript),
    scores: readScores(r.scores),
    interviewScore: numOrNull(r.interview_score),
    overall: numOrNull(r.overall),
    recommendation: readRecommendation(r.recommendation),
    summary: str(r.summary),
    flags: strings(r.flags),
  };
}

/**
 * Flags the pages have words for. The first two are the database's own
 * (0121: no interview could be paid for; 0123: the agent could not score);
 * the rest are the agent's observations (`SCORING_FLAGS`).
 */
export const KNOWN_FLAGS: readonly string[] = [
  "no_interview_quota",
  "scoring_failed",
  "evasive",
  "inconsistent",
  "off_topic",
  "low_engagement",
  "language_barrier",
  "possibly_assisted",
];

export function knownFlags(flags: readonly string[]): string[] {
  return KNOWN_FLAGS.filter((f) => flags.includes(f));
}

// ── Admin ──────────────────────────────────────────────────────────────────

/**
 * The admin's packs field, "10=50000, 50=200000", as the jsonb the RPC takes.
 * Null when a part is not `size=price` with whole positive numbers.
 */
export function parsePacks(text: string): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const part of text.split(/[,;\n]+/)) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(\d{1,4})\s*[=:]\s*([\d\s]+)$/.exec(p);
    if (!m) return null;
    const size = Number(m[1]);
    const price = Number(m[2].replace(/\s+/g, ""));
    if (!(size > 0) || !(price > 0) || !Number.isInteger(price)) return null;
    out[String(size)] = price;
  }
  return out;
}

export function formatPacks(packs: readonly ScreeningPack[]): string {
  return packs.map((p) => `${p.size}=${p.priceUzs}`).join(", ");
}

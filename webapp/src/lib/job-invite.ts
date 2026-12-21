/**
 * Vacancy invite links — the fastest honest way to get the first real
 * vacancies in.
 *
 * Someone from the team talks to an employer (a call, a Telegram chat, an
 * OLX ad), fills in the vacancy for them in admin → "Vakansiya havolasi",
 * and sends the link. The link opens the ordinary post-a-vacancy form with
 * everything filled in and the preview showing; the employer checks it,
 * signs in and publishes it under their own company. Nothing is posted on
 * anyone's behalf, and the link carries no privilege: it fills form fields,
 * the same as typing them.
 *
 * The draft travels in the URL (`?draft=`), base64url-encoded JSON with
 * short keys. Decoding is strict: unknown keys are dropped, every value is
 * type-, length- and enum-checked, and an invite without a title is
 * ignored. Works in the browser (admin page) and on the server (form page).
 */

export const INVITE_PARAM = "draft";

/** Longest `?draft=` value we accept — far above a full invite. */
export const INVITE_MAX_ENCODED = 8000;

export const INVITE_JOB_TYPES = [
  "full_time",
  "part_time",
  "contract",
  "temporary",
  "internship",
  "rotational",
] as const;
export const INVITE_SCHEDULES = ["5_2", "6_1", "4_4", "2_2", "custom"] as const;
export const INVITE_PERIODS = ["hour", "day", "week", "month", "year"] as const;
export type InvitePeriod = (typeof INVITE_PERIODS)[number];
export const DEFAULT_INVITE_PERIOD: InvitePeriod = "month";

export interface JobInvite {
  title: string;
  categoryId?: string;
  city?: string;
  addressText?: string;
  /** Digits only, UZS. */
  salaryMin?: string;
  salaryMax?: string;
  salaryPeriod?: InvitePeriod;
  jobType?: (typeof INVITE_JOB_TYPES)[number];
  schedulePattern?: (typeof INVITE_SCHEDULES)[number];
  nightShift?: boolean;
  contactPhone?: string;
  description?: string;
  requirements?: string;
}

/** Field → short key in the URL, to keep links short enough for chats. */
const KEYS: Record<keyof JobInvite, string> = {
  title: "t",
  categoryId: "c",
  city: "ci",
  addressText: "a",
  salaryMin: "s0",
  salaryMax: "s1",
  salaryPeriod: "p",
  jobType: "j",
  schedulePattern: "sc",
  nightShift: "n",
  contactPhone: "ph",
  description: "d",
  requirements: "r",
};

const MAX_LEN: Partial<Record<keyof JobInvite, number>> = {
  title: 120,
  city: 80,
  addressText: 160,
  description: 2000,
  requirements: 1500,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE = /^\+?[0-9 ()-]{7,20}$/;
const MONEY = /^[0-9]{1,12}$/;

/** Expand explicit UZS units independently from the selected pay period. */
export function normalizeMoney(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/(\d)\s+(?=\d{3}(?:\D|$))/g, "$1")
    .replace(",", ".");
  const scaled =
    /^([0-9]+(?:\.[0-9]+)?)\s*(ming|минг|тыс(?:яч(?:а|и)?)?|mln|млн|m)(?![\p{L}\p{N}])/u.exec(
      s,
    );
  if (scaled) {
    const multiplier = /^(mln|млн|m)$/.test(scaled[2]) ? 1_000_000 : 1_000;
    const amount = String(Math.round(Number(scaled[1]) * multiplier));
    return MONEY.test(amount) ? amount : "";
  }
  const digits = s.replace(/[^0-9]/g, "");
  return MONEY.test(digits) ? String(Number(digits)) : "";
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(raw: string): string {
  const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** Checks and trims a decoded object. Null when there is no usable title. */
export function sanitizeJobInvite(input: unknown): JobInvite | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const o = input as Record<string, unknown>;
  const str = (k: keyof JobInvite): string | undefined => {
    const v = o[k];
    if (typeof v !== "string") return undefined;
    const t = v.trim();
    if (!t) return undefined;
    const max = MAX_LEN[k];
    return max ? t.slice(0, max) : t;
  };
  const oneOf = <T extends string>(k: keyof JobInvite, list: readonly T[]) => {
    const v = str(k);
    return v && (list as readonly string[]).includes(v) ? (v as T) : undefined;
  };

  const title = str("title");
  if (!title) return null;
  const out: JobInvite = { title };

  const categoryId = str("categoryId");
  if (categoryId && UUID.test(categoryId)) out.categoryId = categoryId;
  const city = str("city");
  if (city) out.city = city;
  const addressText = str("addressText");
  if (addressText) out.addressText = addressText;
  const salaryMin = str("salaryMin");
  if (salaryMin && MONEY.test(salaryMin)) out.salaryMin = salaryMin;
  const salaryMax = str("salaryMax");
  if (salaryMax && MONEY.test(salaryMax)) out.salaryMax = salaryMax;
  if (
    out.salaryMin &&
    out.salaryMax &&
    Number(out.salaryMax) < Number(out.salaryMin)
  ) {
    delete out.salaryMax;
  }
  const salaryPeriod = oneOf("salaryPeriod", INVITE_PERIODS);
  if (salaryPeriod) out.salaryPeriod = salaryPeriod;
  const jobType = oneOf("jobType", INVITE_JOB_TYPES);
  if (jobType) out.jobType = jobType;
  const schedulePattern = oneOf("schedulePattern", INVITE_SCHEDULES);
  if (schedulePattern) out.schedulePattern = schedulePattern;
  if (o.nightShift === true) out.nightShift = true;
  const contactPhone = str("contactPhone");
  if (contactPhone && PHONE.test(contactPhone)) out.contactPhone = contactPhone;
  const description = str("description");
  if (description) out.description = description;
  const requirements = str("requirements");
  if (requirements) out.requirements = requirements;
  return out;
}

/** JobInvite → the `?draft=` value. Empty fields are left out. */
export function encodeJobInvite(invite: JobInvite): string {
  const clean = sanitizeJobInvite(invite);
  if (!clean) return "";
  const short: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(clean)) {
    short[KEYS[field as keyof JobInvite]] = value;
  }
  return toBase64Url(JSON.stringify(short));
}

/** The `?draft=` value → a checked JobInvite, or null for anything else. */
export function decodeJobInvite(
  raw: string | null | undefined,
): JobInvite | null {
  if (!raw || raw.length > INVITE_MAX_ENCODED) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(raw));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const short = parsed as Record<string, unknown>;
  const long: Record<string, unknown> = {};
  for (const [field, key] of Object.entries(KEYS)) {
    if (key in short) long[field] = short[key];
  }
  return sanitizeJobInvite(long);
}

/** The fields a link needs before it is worth sending. */
export function missingInviteFields(
  invite: Partial<JobInvite>,
): Array<"title" | "categoryId" | "city" | "salaryMin"> {
  const missing: Array<"title" | "categoryId" | "city" | "salaryMin"> = [];
  if (!invite.title?.trim()) missing.push("title");
  if (!invite.categoryId) missing.push("categoryId");
  if (!invite.city?.trim()) missing.push("city");
  if (!invite.salaryMin) missing.push("salaryMin");
  return missing;
}

/**
 * Rows pasted from a spreadsheet (tab-separated, as Google Sheets and Excel
 * copy them; a `;`-separated CSV works too) → invites. Columns, in order:
 * title · category · city · salary from · salary to · phone · description.
 * A first row that looks like a header ("Lavozim", "Title"…) is skipped.
 * Categories match by name, ignoring case and apostrophe style.
 * The admin chooses the pay period separately. Preserve every trailing
 * description cell, including text that happens to look like a unit.
 */
export function parseInviteRows(
  text: string,
  categories: ReadonlyArray<{ id: string; name: string }>,
  salaryPeriod: InvitePeriod = DEFAULT_INVITE_PERIOD,
): Array<{ row: number; invite: Partial<JobInvite>; category: string }> {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[ʻʼ‘’`´]/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  const byName = new Map(categories.map((c) => [norm(c.name), c.id]));
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const out: Array<{
    row: number;
    invite: Partial<JobInvite>;
    category: string;
  }> = [];
  lines.forEach((line, i) => {
    const cells = (
      line.includes("\t") ? line.split("\t") : line.split(";")
    ).map((c) => c.trim());
    const [
      title = "",
      category = "",
      city = "",
      from = "",
      to = "",
      phone = "",
      ...rest
    ] = cells;
    if (
      i === 0 &&
      /^(lavozim|vakansiya|nomi|title|job|должность|вакансия)/i.test(title)
    ) {
      return;
    }
    const invite: Partial<JobInvite> = {
      title: title.slice(0, MAX_LEN.title),
      categoryId: byName.get(norm(category)),
      city: city.slice(0, MAX_LEN.city) || undefined,
      salaryMin: normalizeMoney(from) || undefined,
      salaryMax: normalizeMoney(to) || undefined,
      contactPhone: PHONE.test(phone) ? phone : undefined,
      description:
        rest.join(" ").trim().slice(0, MAX_LEN.description) || undefined,
      salaryPeriod,
    };
    out.push({ row: i + 1, invite, category });
  });
  return out;
}

/**
 * Subscription catalog helpers for the admin panel (0109). Pure: what a plan's
 * `entitlements` object says in words, the check an edited one must pass
 * before it is saved, and the `platform_settings['subscriptions']` value with
 * its defaults. The database functions read the same keys.
 */

/** A flag (`true`) or a monthly limit (a number; -1 = no limit). */
export type Entitlements = Record<string, boolean | number>;

/** Uzbek only, like the rest of the panel (see `adminStrings`). */
export const ENTITLEMENT_LABELS: Record<string, string> = {
  // Seeker
  early_access: "5 mln dan yuqori va premium ishlarga darhol ariza",
  premium_collections: "«Yuqori maosh» va «Premium kompaniyalar» toʻplamlari",
  instant_alerts: "Yangi ishlar haqida darhol xabar",
  saved_searches: "Saqlangan qidiruvlar",
  application_priority: "Ariza roʻyxat tepasida turadi",
  resume_priority: "Rezyume qidiruvda yuqorida chiqadi",
  resume_views: "Rezyumeni kim koʻrgani",
  resume_broadcast: "Rezyumeni ish beruvchilarga yuborish (oyiga)",
  fast_verification: "Navbatsiz tekshiruv",
  // Employer
  applicant_filters: "Arizalar filtri",
  screening_autosort: "Savollar boʻyicha avtomatik saralash",
  candidate_contacts: "Tavsiya etilgan nomzodlar kontakti (oyiga)",
  candidate_invites: "Nomzodlarga taklif (oyiga)",
  brand_listings: "Brend eʼlon (oyiga)",
  premium_listings: "Barcha eʼlonlar Premium",
  vetted_shortlist: "Filtrdan oʻtgan, tajribali nomzodlar roʻyxati",
  verified_shortlist: "Faqat tekshirilgan nomzodlar roʻyxati",
  premium_employer: "«Premium ish beruvchi» belgisi",
  analytics: "Tahlil",
  team_seats: "Kabinetda bir nechta xodim",
};

/**
 * One line per thing the plan gives. The order is the label list's, not the
 * stored object's: jsonb keeps keys sorted by length, which reads as random.
 * A key the panel has no label for comes last, shown as it is stored rather
 * than hidden. A flag that is off and a limit of 0 give nothing and are left
 * out.
 */
export function describeEntitlements(entitlements: Entitlements): string[] {
  const known = Object.keys(ENTITLEMENT_LABELS).filter(
    (k) => k in entitlements,
  );
  const unknown = Object.keys(entitlements).filter(
    (k) => !(k in ENTITLEMENT_LABELS),
  );
  const lines: string[] = [];
  for (const key of [...known, ...unknown]) {
    const value = entitlements[key];
    const label = ENTITLEMENT_LABELS[key] ?? key;
    if (value === true) lines.push(label);
    else if (typeof value === "number" && value < 0)
      lines.push(`${label}: cheksiz`);
    else if (typeof value === "number" && value > 0)
      lines.push(`${label}: ${value} ta`);
  }
  return lines;
}

/**
 * The edited JSON of a plan, or null when it is not something the database
 * functions can read: an object whose every value is a boolean or a whole
 * number from -1 up.
 */
export function parseEntitlements(text: string): Entitlements | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return null;
  const out: Entitlements = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) return null;
    if (typeof value === "boolean") out[key] = value;
    else if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= -1
    )
      out[key] = value;
    else return null;
  }
  return out;
}

/** What the admin stored under the `entitlements` column, read defensively. */
export function readEntitlements(value: unknown): Entitlements {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return {};
  const out: Entitlements = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "boolean" || typeof v === "number") out[key] = v;
  }
  return out;
}

export interface SubscriptionSettings {
  /** The master switch: off = nothing is gated and nothing can be bought. */
  enabled: boolean;
  /** Monthly pay above this makes a vacancy premium. */
  premiumSalaryUzs: number;
  /** How long a premium vacancy takes applications from subscribers only. */
  earlyAccessHours: number;
  /** Rate used to compare a USD vacancy with the threshold. */
  usdUzs: number;
}

export const SUBSCRIPTION_SETTINGS_DEFAULTS: SubscriptionSettings = {
  enabled: false,
  premiumSalaryUzs: 5_000_000,
  earlyAccessHours: 48,
  usdUzs: 12_500,
};

function nonNegative(value: unknown, fallback: number): number {
  const n =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** `platform_settings['subscriptions'].value` with the database's defaults. */
export function readSubscriptionSettings(value: unknown): SubscriptionSettings {
  const v = (value ?? {}) as Record<string, unknown>;
  const d = SUBSCRIPTION_SETTINGS_DEFAULTS;
  return {
    enabled: v.enabled === true,
    premiumSalaryUzs: nonNegative(v.premium_salary_uzs, d.premiumSalaryUzs),
    earlyAccessHours: nonNegative(v.early_access_hours, d.earlyAccessHours),
    usdUzs: nonNegative(v.usd_uzs, d.usdUzs),
  };
}

/** The stored shape, with the keys the database functions look for. */
export function subscriptionSettingsValue(s: SubscriptionSettings) {
  return {
    enabled: s.enabled,
    premium_salary_uzs: s.premiumSalaryUzs,
    early_access_hours: s.earlyAccessHours,
    usd_uzs: s.usdUzs,
  };
}

/** running / queued / ended / cancelled, for the periods table. */
export function subscriptionState(
  row: { startsAt: string; endsAt: string; cancelledAt: string | null },
  now: Date,
): "cancelled" | "ended" | "queued" | "running" {
  if (row.cancelledAt) return "cancelled";
  const t = now.getTime();
  if (new Date(row.endsAt).getTime() <= t) return "ended";
  if (new Date(row.startsAt).getTime() > t) return "queued";
  return "running";
}

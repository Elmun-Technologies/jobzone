/**
 * Automatic scam flags (migration 0106). The database files them in the
 * report queue with no reporter and details "auto: <code>, <code>"; this
 * turns that into the panel's words (the admin panel is Uzbek-only).
 */
export const AUTO_FLAG_LABEL: Record<string, string> = {
  upfront_fee: "Nomzoddan oldindan pul soʻraladi",
  abroad_guarantee: "Chet elda ish, kafolat yoki tilsiz viza vaʼdasi",
  pyramid_crypto: "Kripto, forex yoki tarmoq marketingi",
  passport_hold: "Pasport ish beruvchida qoladi",
  easy_money: "“Oson pul”, sarmoyasiz daromad",
  salary_outlier: "Maosh haddan tashqari baland",
};

export const AUTO_REPORTER = "Avtomatik tekshiruv";

/** The signal codes of an automatic report, or null for a person's report. */
export function autoFlagCodes(
  details: string | null,
  hasReporter: boolean,
): string[] | null {
  if (hasReporter || !details?.startsWith("auto:")) return null;
  return details
    .slice("auto:".length)
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
}

/** One line for the details column: the labels, unknown codes as they are. */
export function autoFlagText(codes: string[]): string {
  return codes.map((c) => AUTO_FLAG_LABEL[c] ?? c).join(" · ");
}

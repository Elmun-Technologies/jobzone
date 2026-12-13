// The integration keys an admin saves in the panel (migration 0111). Pure:
// shared by the page, the server actions and their tests.

export const INTEGRATION_NAMES = [
  "anthropic_api_key",
  "telegram_bot_token",
] as const;

export type IntegrationName = (typeof INTEGRATION_NAMES)[number];

export function isIntegrationName(v: unknown): v is IntegrationName {
  return (INTEGRATION_NAMES as readonly string[]).includes(String(v));
}

/** What the `integrations` edge function says about a key it tried. */
export const CHECK_CODES = [
  "ok",
  "invalid_key",
  "no_credit",
  "no_access",
  "rate_limited",
  "unreachable",
  "error",
] as const;

export type CheckCode = (typeof CHECK_CODES)[number];

export function asCheckCode(v: unknown): CheckCode | null {
  return (CHECK_CODES as readonly string[]).includes(String(v))
    ? (v as CheckCode)
    : null;
}

/**
 * Why a pasted value cannot be this key, before anything is sent anywhere:
 * "empty", or "format" (a bot's @username in the token field, a sentence, two
 * keys at once). null when it looks right.
 *
 * Deliberately loose on the Claude key (only its fixed prefix): the live check
 * is what decides, and a format Anthropic changes must not lock the panel.
 */
export function keyFormatProblem(
  name: IntegrationName,
  value: string,
): "empty" | "format" | null {
  const v = value.trim();
  if (!v) return "empty";
  if (/\s/.test(v) || v.length < 20 || v.length > 400) return "format";
  if (name === "anthropic_api_key")
    return v.startsWith("sk-ant-") ? null : "format";
  return /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(v) ? null : "format";
}

/** A bot's @username as it may travel in a redirect, or null. */
export function safeBotUsername(v: unknown): string | null {
  const s = String(v ?? "");
  return /^@[A-Za-z0-9_]{3,40}$/.test(s) ? s : null;
}

/**
 * Where the key the functions use comes from: saved in the panel, only in the
 * server's environment, or nowhere. `source` is the edge function's own view
 * (undefined when it could not be asked); a saved row decides without it.
 */
export function integrationState(
  isSet: boolean,
  source: "panel" | "env" | null | undefined,
): "panel" | "env" | "none" {
  if (isSet) return "panel";
  return source === "env" ? "env" : "none";
}

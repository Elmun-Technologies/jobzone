// The integrations an admin enters in the panel (migrations 0111, 0127).
// Pure: shared by the page, the server actions and their tests.

import { isPublicIntegrationName, PUBLIC_VALUE_RULES } from "@/lib/site-config";

export type IntegrationKind = "secret" | "public";

/** The page's sections, in order. */
export const INTEGRATION_GROUPS = [
  "ai",
  "telegram",
  "messaging",
  "maps",
  "analytics",
  "seo",
] as const;

export type IntegrationGroup = (typeof INTEGRATION_GROUPS)[number];

export interface IntegrationEntry {
  /** The name in integration_catalog() (0127). */
  name: string;
  /** A secret is never read back; a public value is shown in full. */
  kind: IntegrationKind;
  group: IntegrationGroup;
  /** The env var that still applies when nothing is saved in the panel. */
  envName: string;
  /** Who reads it: the edge functions or the web app's own server. */
  readBy: "edge" | "web";
  /** The `integrations` edge function can try it live. */
  checkable: boolean;
}

/**
 * Every integration, in page order. To add one: a line in a new migration's
 * integration_catalog() (+ its format in integration_value_problem()), an
 * entry here, and its copy in adminStrings.integrations.items.
 */
export const INTEGRATION_CATALOG = [
  {
    name: "anthropic_api_key",
    kind: "secret",
    group: "ai",
    envName: "ANTHROPIC_API_KEY",
    readBy: "edge",
    checkable: true,
  },
  {
    name: "glm_api_key",
    kind: "secret",
    group: "ai",
    envName: "GLM_API_KEY",
    readBy: "web",
    checkable: false,
  },
  {
    name: "telegram_bot_token",
    kind: "secret",
    group: "telegram",
    envName: "TELEGRAM_BOT_TOKEN",
    readBy: "edge",
    checkable: true,
  },
  {
    name: "telegram_gateway_token",
    kind: "secret",
    group: "telegram",
    envName: "TELEGRAM_GATEWAY_TOKEN",
    readBy: "edge",
    checkable: false,
  },
  {
    name: "resend_api_key",
    kind: "secret",
    group: "messaging",
    envName: "RESEND_API_KEY",
    readBy: "edge",
    checkable: false,
  },
  {
    name: "yandex_maps_key",
    kind: "public",
    group: "maps",
    envName: "NEXT_PUBLIC_YANDEX_MAPS_API_KEY",
    readBy: "web",
    checkable: false,
  },
  {
    name: "yandex_geocoder_key",
    kind: "secret",
    group: "maps",
    envName: "YANDEX_GEOCODER_API_KEY",
    readBy: "web",
    checkable: false,
  },
  {
    name: "yandex_metrika_id",
    kind: "public",
    group: "analytics",
    envName: "NEXT_PUBLIC_YANDEX_METRICA_ID",
    readBy: "web",
    checkable: false,
  },
  {
    name: "google_analytics_id",
    kind: "public",
    group: "analytics",
    envName: "NEXT_PUBLIC_GA_MEASUREMENT_ID",
    readBy: "web",
    checkable: false,
  },
  {
    name: "meta_pixel_id",
    kind: "public",
    group: "analytics",
    envName: "NEXT_PUBLIC_META_PIXEL_ID",
    readBy: "web",
    checkable: false,
  },
  {
    name: "google_site_verification",
    kind: "public",
    group: "seo",
    envName: "NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION",
    readBy: "web",
    checkable: false,
  },
  {
    name: "yandex_verification",
    kind: "public",
    group: "seo",
    envName: "NEXT_PUBLIC_YANDEX_VERIFICATION",
    readBy: "web",
    checkable: false,
  },
  {
    name: "bing_verification",
    kind: "public",
    group: "seo",
    envName: "NEXT_PUBLIC_BING_VERIFICATION",
    readBy: "web",
    checkable: false,
  },
] as const satisfies readonly IntegrationEntry[];

export type IntegrationName = (typeof INTEGRATION_CATALOG)[number]["name"];

export const INTEGRATION_NAMES: readonly IntegrationName[] =
  INTEGRATION_CATALOG.map((e) => e.name);

export function isIntegrationName(v: unknown): v is IntegrationName {
  return (INTEGRATION_NAMES as readonly string[]).includes(String(v));
}

export function integrationEntry(name: IntegrationName): IntegrationEntry {
  return INTEGRATION_CATALOG.find((e) => e.name === name)!;
}

/** The checkable names (a live check exists in the edge function). */
export function isCheckable(name: IntegrationName): boolean {
  return integrationEntry(name).checkable;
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
 * Why a pasted value cannot be this integration's, before anything is sent
 * anywhere: "empty", or "format" (a bot's @username in the token field, a
 * sentence, two keys at once, a whole meta tag instead of its content). null
 * when it looks right. Mirrors integration_value_problem() (0127).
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
  if (isPublicIntegrationName(name)) {
    return PUBLIC_VALUE_RULES[name].test(v) ? null : "format";
  }
  if (/\s/.test(v) || v.length < 20 || v.length > 400) return "format";
  if (name === "anthropic_api_key")
    return v.startsWith("sk-ant-") ? null : "format";
  if (name === "telegram_bot_token")
    return /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(v) ? null : "format";
  return null;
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

/**
 * The Claude models the panel offers (claude_model_names() in 0161), best
 * first, with Anthropic's list prices in US dollars per million tokens.
 */
export const CLAUDE_MODELS = [
  { id: "claude-opus-5-6", name: "Claude Opus 5.6", input: 4, output: 20 },
  { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", input: 2, output: 10 },
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", input: 4, output: 20 },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", input: 2, output: 10 },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", input: 0.1, output: 0.5 },
] as const;

export type ClaudeModelId = (typeof CLAUDE_MODELS)[number]["id"];

/**
 * A model is chosen twice (0161): for the agents (interview, résumé, employer
 * bot, job text) and for the vacancy import, which reads over a thousand
 * posts a day and so decides the bill.
 */
export const CLAUDE_USES = ["agents", "import"] as const;
export type ClaudeUse = (typeof CLAUDE_USES)[number];

export function isClaudeUse(v: unknown): v is ClaudeUse {
  return CLAUDE_USES.some((u) => u === v);
}

/** What the functions use when nothing is chosen. */
export const DEFAULT_CLAUDE_MODEL: Record<ClaudeUse, ClaudeModelId> = {
  agents: "claude-opus-5-6",
  import: "claude-haiku-5-5",
};

export function isClaudeModel(v: unknown): v is ClaudeModelId {
  return CLAUDE_MODELS.some((m) => m.id === v);
}

/**
 * A rough price of reading 1 000 imported posts on [model], in US dollars:
 * one post is about 2 000 input tokens (instructions + the advert) and 600
 * output tokens (thinking + the extracted vacancy). Only for comparing the
 * models; the real figure is in the Anthropic Console.
 */
export function costPer1000Posts(model: ClaudeModelId): number {
  const m = CLAUDE_MODELS.find((x) => x.id === model) ?? CLAUDE_MODELS[0];
  return (
    Math.round(((2000 * m.input + 600 * m.output) / 1_000_000) * 1000 * 100) /
    100
  );
}

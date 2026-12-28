import "server-only";

import { hasSupabase } from "@/lib/data/supabase-env";
import { serverSecretEnvSet } from "@/lib/server-integrations";
import { isPublicIntegrationName } from "@/lib/site-config";
import { publicEnvFallbackSet } from "@/lib/site-integrations";
import { createClient } from "@/lib/supabase/server";

import {
  asCheckCode,
  type CheckCode,
  type ClaudeModelId,
  type ClaudeUse,
  DEFAULT_CLAUDE_MODEL,
  INTEGRATION_CATALOG,
  type IntegrationEntry,
  type IntegrationName,
  isClaudeModel,
  isIntegrationName,
} from "../integrations";

export interface AdminIntegrationRow {
  name: IntegrationName;
  entry: IntegrationEntry;
  /** Saved in the panel. */
  isSet: boolean;
  /** The saved value's last four characters. A secret itself is never read. */
  endsWith: string | null;
  /** A public value in full (it is in every page's HTML anyway); null for a secret. */
  publicValue: string | null;
  updatedAt: string | null;
  updatedByName: string | null;
  /**
   * Where the value in use comes from. For a key the edge functions read, as
   * they see it (undefined when the `integrations` function could not be
   * asked: backend not updated); for one the web app reads, its own env.
   */
  source: "panel" | "env" | null | undefined;
}

interface EdgeResponse {
  ok?: boolean;
  sources?: Record<string, "panel" | "env" | null>;
  model?: string;
  check?: { name?: string; code?: string; detail?: string } | null;
}

export interface IntegrationCheck {
  code: CheckCode;
  detail: string | null;
}

/**
 * Asks the `integrations` edge function, with the admin's own session.
 * `check` runs a live check of that key; `value` checks a candidate instead of
 * the saved one; `model` checks the Claude key on that model instead of the
 * one in use. Null when the function cannot be reached.
 */
export async function askIntegrations(
  check?: IntegrationName,
  value?: string,
  model?: ClaudeModelId,
): Promise<{
  sources: Record<string, "panel" | "env" | null>;
  check: IntegrationCheck | null;
} | null> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.functions.invoke<EdgeResponse>(
      "integrations",
      {
        body: check
          ? { check, ...(value ? { value } : {}), ...(model ? { model } : {}) }
          : {},
        // A live check is one real call to the service (Claude: up to 30 s).
        timeout: check ? 40_000 : 8_000,
      },
    );
    if (error || !data?.ok) {
      // Never log the request: it may carry a candidate key.
      if (error) console.error("integrations function failed", error.message);
      return null;
    }
    const code = asCheckCode(data.check?.code);
    return {
      sources: data.sources ?? {},
      check: code
        ? {
            code,
            detail:
              typeof data.check?.detail === "string" ? data.check.detail : null,
          }
        : null,
    };
  } catch (e) {
    console.error(
      "askIntegrations failed",
      e instanceof Error ? e.message : "unknown error",
    );
    return null;
  }
}

/** Where the value in use comes from (see AdminIntegrationRow.source). */
function sourceOf(
  name: IntegrationName,
  entry: IntegrationEntry,
  isSet: boolean,
  edgeSources: Record<string, "panel" | "env" | null> | undefined,
): "panel" | "env" | null | undefined {
  if (entry.readBy === "edge") {
    return edgeSources ? (edgeSources[name] ?? null) : undefined;
  }
  if (isSet) return "panel";
  const envSet = isPublicIntegrationName(name)
    ? publicEnvFallbackSet(name)
    : name === "glm_api_key" || name === "yandex_geocoder_key"
      ? serverSecretEnvSet(name)
      : false;
  return envSet ? "env" : null;
}

/**
 * Every known integration with its state. Null when the list cannot be read at all
 * (no backend, or the 0111 migration is not applied yet).
 */
export async function getAdminIntegrations(): Promise<
  AdminIntegrationRow[] | null
> {
  if (!hasSupabase()) return null;
  try {
    const supabase = await createClient();
    const [list, edge] = await Promise.all([
      supabase.rpc("admin_integrations"),
      askIntegrations(),
    ]);
    if (list.error) {
      console.error("admin_integrations failed", list.error);
      return null;
    }
    const saved = new Map(
      ((list.data ?? []) as Record<string, unknown>[])
        .filter((r) => isIntegrationName(r.name))
        .map((r) => [r.name as IntegrationName, r]),
    );
    return INTEGRATION_CATALOG.map((entry): AdminIntegrationRow => {
      const name = entry.name;
      const r = saved.get(name);
      const isSet = r?.is_set === true;
      return {
        name,
        entry,
        isSet,
        endsWith: typeof r?.ends_with === "string" ? r.ends_with : null,
        publicValue:
          entry.kind === "public" && typeof r?.public_value === "string"
            ? r.public_value
            : null,
        updatedAt: typeof r?.updated_at === "string" ? r.updated_at : null,
        updatedByName:
          typeof r?.updated_by_name === "string" ? r.updated_by_name : null,
        source: sourceOf(name, entry, isSet, edge?.sources),
      };
    });
  } catch (e) {
    console.error("getAdminIntegrations failed", e);
    return null;
  }
}

/** The Claude model chosen for [use] (claude_model()); the default when it cannot be read. */
export async function getClaudeModel(use: ClaudeUse): Promise<ClaudeModelId> {
  const fallback = DEFAULT_CLAUDE_MODEL[use];
  if (!hasSupabase()) return fallback;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("claude_model", { p_use: use });
    if (error) {
      console.error("claude_model failed", error.message);
      return fallback;
    }
    return isClaudeModel(data) ? data : fallback;
  } catch {
    return fallback;
  }
}

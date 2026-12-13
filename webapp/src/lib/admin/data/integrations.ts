import "server-only";

import { hasSupabase } from "@/lib/data/supabase-env";
import { createClient } from "@/lib/supabase/server";

import {
  asCheckCode,
  type CheckCode,
  type ClaudeModelId,
  DEFAULT_CLAUDE_MODEL,
  INTEGRATION_NAMES,
  type IntegrationName,
  isClaudeModel,
  isIntegrationName,
} from "../integrations";

export interface AdminIntegrationRow {
  name: IntegrationName;
  /** Saved in the panel. */
  isSet: boolean;
  /** The saved key's last four characters. The value itself is never read. */
  endsWith: string | null;
  updatedAt: string | null;
  updatedByName: string | null;
  /**
   * Where the key the edge functions use comes from, as they see it; undefined
   * when the `integrations` function could not be asked (backend not updated).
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

/**
 * Every known key with its state. Null when the list cannot be read at all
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
    return INTEGRATION_NAMES.map((name) => {
      const r = saved.get(name);
      return {
        name,
        isSet: r?.is_set === true,
        endsWith: typeof r?.ends_with === "string" ? r.ends_with : null,
        updatedAt: typeof r?.updated_at === "string" ? r.updated_at : null,
        updatedByName:
          typeof r?.updated_by_name === "string" ? r.updated_by_name : null,
        source: edge ? (edge.sources[name] ?? null) : undefined,
      };
    });
  } catch (e) {
    console.error("getAdminIntegrations failed", e);
    return null;
  }
}

/** The Claude model every AI feature uses (claude_model()); the default when it cannot be read. */
export async function getClaudeModel(): Promise<ClaudeModelId> {
  if (!hasSupabase()) return DEFAULT_CLAUDE_MODEL;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("claude_model");
    if (error) {
      console.error("claude_model failed", error.message);
      return DEFAULT_CLAUDE_MODEL;
    }
    return isClaudeModel(data) ? data : DEFAULT_CLAUDE_MODEL;
  } catch {
    return DEFAULT_CLAUDE_MODEL;
  }
}

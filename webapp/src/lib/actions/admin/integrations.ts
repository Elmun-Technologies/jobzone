"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";

import { askIntegrations } from "@/lib/admin/data/integrations";
import { getTelegramBotStatus } from "@/lib/admin/data/telegram-bot";
import {
  type IntegrationName,
  isCheckable,
  isClaudeModel,
  isClaudeUse,
  isIntegrationName,
  keyFormatProblem,
  safeBotUsername,
} from "@/lib/admin/integrations";
import { hasSupabase } from "@/lib/data/supabase-env";
import { normalizeAppLocale } from "@/lib/safe-origin";
import { forgetServerIntegrationSecrets } from "@/lib/server-integrations";
import { SITE_INTEGRATIONS_TAG } from "@/lib/site-config";
import { createClient } from "@/lib/supabase/server";

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function backPath(formData: FormData): string {
  const locale = normalizeAppLocale(field(formData, "locale"));
  return `/${locale}/admin/integrations`;
}

/** The key the form is about; anything else goes back with an error. */
function nameOf(formData: FormData, backTo: string): IntegrationName {
  const name = field(formData, "name");
  if (!isIntegrationName(name) || !hasSupabase()) {
    redirect(`${backTo}?notice=err`);
  }
  return name as IntegrationName;
}

/** The redirect after a check: its code, and the bot's name when there is one. */
function checkQuery(
  name: IntegrationName,
  check: { code: string; detail: string | null } | null,
): string {
  const q = new URLSearchParams({ name, check: check?.code ?? "unknown" });
  const bot =
    name === "telegram_bot_token" ? safeBotUsername(check?.detail) : null;
  if (bot) q.set("bot", bot);
  return q.toString();
}

/**
 * A saved or removed value is in use at once: the pages' cached public values
 * (analytics ids, verification codes, the Maps key — read by the root layout)
 * expire now, and this server forgets the secrets it remembered. The edge
 * functions pick a change up within their own minute.
 */
function applyEverywhere(backTo: string): void {
  updateTag(SITE_INTEGRATIONS_TAG);
  forgetServerIntegrationSecrets();
  revalidatePath(backTo);
}

/**
 * Saves a value. A key with a live check (Claude, the bot token) is tried
 * first, so a mistyped key never replaces a working one; an account problem
 * (no credit, a limit) does not stop the save, the page says what is wrong
 * instead. The others are checked by their format only. A secret goes to the
 * database RPC and to the check only — never into a URL or a log.
 */
export async function saveIntegrationKey(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const name = nameOf(formData, backTo);
  const value = field(formData, "value");

  const problem = keyFormatProblem(name, value);
  if (problem) redirect(`${backTo}?notice=${problem}&name=${name}`);

  const checkable = isCheckable(name);
  const tried = checkable ? await askIntegrations(name, value) : null;
  if (tried?.check?.code === "invalid_key") {
    redirect(`${backTo}?notice=rejected&name=${name}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_integration_secret", {
    p_name: name,
    p_value: value,
  });
  if (error) {
    console.error("admin_set_integration_secret failed", error.message);
    redirect(`${backTo}?notice=err`);
  }

  // A new bot token: point Telegram at our webhook with it right away.
  if (name === "telegram_bot_token") await getTelegramBotStatus(true);

  applyEverywhere(backTo);
  if (!checkable) redirect(`${backTo}?notice=saved_plain&name=${name}`);
  redirect(`${backTo}?notice=saved&${checkQuery(name, tried?.check ?? null)}`);
}

/** Tries the key in use and reports what the service said. */
export async function checkIntegrationKey(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const name = nameOf(formData, backTo);
  if (!isCheckable(name)) redirect(`${backTo}?notice=err`);
  const tried = await askIntegrations(name);
  redirect(
    `${backTo}?notice=checked&${checkQuery(name, tried?.check ?? null)}`,
  );
}

export async function clearIntegrationKey(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const name = nameOf(formData, backTo);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_clear_integration_secret", {
    p_name: name,
  });
  if (error) {
    console.error("admin_clear_integration_secret failed", error.message);
    redirect(`${backTo}?notice=err`);
  }
  applyEverywhere(backTo);
  redirect(`${backTo}?notice=cleared&name=${name}`);
}

/**
 * Switches the agents, or the vacancy import, to another Claude model. The key in use is tried
 * on that model first: a model the account may not use is refused, so the
 * import never stops on a choice made here. Without a key the choice is just
 * saved (it applies once a key is entered).
 */
export async function saveClaudeModel(formData: FormData): Promise<void> {
  const backTo = backPath(formData);
  const model = field(formData, "model");
  const use = field(formData, "use");
  if (!isClaudeModel(model) || !isClaudeUse(use) || !hasSupabase()) {
    redirect(`${backTo}?notice=err`);
  }

  const tried = await askIntegrations("anthropic_api_key", undefined, model);
  const keySet = tried ? tried.sources.anthropic_api_key != null : false;
  if (keySet && tried?.check?.code === "no_access") {
    redirect(`${backTo}?notice=model_denied&use=${use}&model=${model}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_claude_model", {
    p_model: model,
    p_use: use,
  });
  if (error) {
    console.error("admin_set_claude_model failed", error.message);
    redirect(`${backTo}?notice=err`);
  }
  revalidatePath(backTo);
  const check = keySet ? (tried?.check?.code ?? "unknown") : "nokey";
  redirect(`${backTo}?notice=model&use=${use}&model=${model}&check=${check}`);
}

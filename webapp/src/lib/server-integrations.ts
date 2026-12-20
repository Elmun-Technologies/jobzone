import "server-only";

// Secret integration keys the web app's own server code uses (the Yandex
// Geocoder key, the GLM key of the AI writers). They are entered in the admin
// panel (Integratsiyalar, migration 0127) and read through
// `integration_secret(name)`, which only the service role may call; the old
// env var of the same meaning stays as a fallback.
//
// One read is remembered for a minute per server process, so a replaced key
// is in use within a minute and a busy action does not ask the database on
// every call. The value never enters Next's data cache (no-store) — it is a
// secret, and that cache lives on disk.

export type ServerSecretName = "yandex_geocoder_key" | "glm_api_key";

// Read at call time (not inlined): server-only env vars.
const ENV_NAME: Record<ServerSecretName, string> = {
  yandex_geocoder_key: "YANDEX_GEOCODER_API_KEY",
  glm_api_key: "GLM_API_KEY",
};

const REMEMBER_MS = 60_000;
// A failed read (database restarting) is retried sooner than a good one.
const REMEMBER_FAILURE_MS = 10_000;

const remembered = new Map<
  ServerSecretName,
  { value: string | null; until: number }
>();

/** Drops what is remembered (tests; nothing else needs it). */
export function forgetServerIntegrationSecrets(): void {
  remembered.clear();
}

function fromEnv(name: ServerSecretName): string | null {
  return process.env[ENV_NAME[name]]?.trim() || null;
}

/** Whether the env fallback holds a value for this key. */
export function serverSecretEnvSet(name: ServerSecretName): boolean {
  return fromEnv(name) !== null;
}

/** The panel's value: a string, null when none is saved, undefined on failure. */
async function fromPanel(
  name: ServerSecretName,
): Promise<string | null | undefined> {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) return undefined;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/integration_secret`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_name: name }),
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return undefined;
    const value: unknown = await res.json();
    return typeof value === "string" && value.trim() ? value.trim() : null;
  } catch {
    return undefined;
  }
}

/**
 * The key in use: the admin panel's, else the env var's, else null. Without
 * the service-role key the panel cannot be read and the env var decides.
 */
export async function serverIntegrationSecret(
  name: ServerSecretName,
  now: () => number = Date.now,
): Promise<string | null> {
  // No service-role key: the panel cannot be asked, the env var decides.
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return fromEnv(name);
  }
  const hit = remembered.get(name);
  if (hit && hit.until > now()) return hit.value;
  const panel = await fromPanel(name);
  const value = panel || fromEnv(name);
  remembered.set(name, {
    value,
    until: now() + (panel === undefined ? REMEMBER_FAILURE_MS : REMEMBER_MS),
  });
  return value;
}

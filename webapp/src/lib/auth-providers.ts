import "server-only";

/**
 * Which sign-in methods the backend has switched on, so the sign-in and
 * sign-up pages offer only those. Auth answers this at /auth/v1/settings
 * (`external.google`, `external.phone`, `external.email`).
 *
 * A button for a method that is off leads to a raw JSON error from the auth
 * server ("provider is not enabled"), so it is hidden. When the settings
 * cannot be read, every method is shown, as before: a hiccup must never take
 * a working method away.
 */
export interface AuthProviders {
  email: boolean;
  google: boolean;
  phone: boolean;
}

export const ALL_AUTH_PROVIDERS: AuthProviders = {
  email: true,
  google: true,
  phone: true,
};

export function parseAuthSettings(body: unknown): AuthProviders {
  const external =
    body && typeof body === "object" && "external" in body
      ? (body as { external: unknown }).external
      : null;
  if (!external || typeof external !== "object") return ALL_AUTH_PROVIDERS;
  const ext = external as Record<string, unknown>;
  const on = (key: keyof AuthProviders) =>
    typeof ext[key] === "boolean" ? (ext[key] as boolean) : true;
  const providers = {
    email: on("email"),
    google: on("google"),
    phone: on("phone"),
  };
  // Never leave a page with no way in.
  return providers.email || providers.google || providers.phone
    ? providers
    : ALL_AUTH_PROVIDERS;
}

export async function getAuthProviders(): Promise<AuthProviders> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return ALL_AUTH_PROVIDERS;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/auth/v1/settings`, {
      headers: { apikey: key },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return ALL_AUTH_PROVIDERS;
    return parseAuthSettings(await res.json());
  } catch {
    return ALL_AUTH_PROVIDERS;
  }
}

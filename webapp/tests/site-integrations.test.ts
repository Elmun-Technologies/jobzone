import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  EMPTY_SITE_CONFIG,
  SITE_INTEGRATIONS_TAG,
  siteConfigFrom,
  validPublicValue,
} from "@/lib/site-config";

// The public integration values the pages use (admin Integratsiyalar, 0127):
// the panel's value wins, the old NEXT_PUBLIC_* env var is the fallback, and
// anything that breaks its format is dropped — it is written into HTML.

describe("siteConfigFrom", () => {
  it("is empty with nothing saved and no env", () => {
    expect(siteConfigFrom(null, {})).toEqual(EMPTY_SITE_CONFIG);
    expect(siteConfigFrom({}, {})).toEqual(EMPTY_SITE_CONFIG);
    expect(siteConfigFrom([], {})).toEqual(EMPTY_SITE_CONFIG);
    expect(siteConfigFrom("junk", {})).toEqual(EMPTY_SITE_CONFIG);
  });

  it("takes the panel's values over the env's, field by field", () => {
    const config = siteConfigFrom(
      {
        yandex_metrika_id: "98765432",
        google_analytics_id: "G-PANEL123",
        bing_verification: "0A1B2C3D4E5F",
      },
      {
        yandex_metrika_id: "11111111",
        meta_pixel_id: "123456789012345",
        yandex_maps_key: "0a1b2c3d-4e5f-6789-abcd-ef0123456789",
        google_site_verification: "env-google-code",
      },
    );
    expect(config).toEqual({
      yandexMapsKey: "0a1b2c3d-4e5f-6789-abcd-ef0123456789",
      metrikaId: "98765432",
      gaId: "G-PANEL123",
      metaPixelId: "123456789012345",
      googleVerification: "env-google-code",
      yandexVerification: null,
      bingVerification: "0A1B2C3D4E5F",
    });
  });

  it("drops a value that could break out of its HTML or script", () => {
    const config = siteConfigFrom(
      {
        meta_pixel_id: "1');alert(1);//",
        google_analytics_id: "G-ABC'><script>",
        yandex_maps_key: 'key&lang=xx"><img src=x>',
        google_site_verification: '"><script>alert(1)</script>',
      },
      {
        // A bad panel value falls back to a good env value.
        meta_pixel_id: "123456789012345",
        yandex_metrika_id: "123</script>",
      },
    );
    expect(config.metaPixelId).toBe("123456789012345");
    expect(config.gaId).toBeNull();
    expect(config.yandexMapsKey).toBeNull();
    expect(config.googleVerification).toBeNull();
    expect(config.metrikaId).toBeNull();
  });

  it("trims and checks one value", () => {
    expect(validPublicValue("yandex_metrika_id", " 98765432 ")).toBe(
      "98765432",
    );
    expect(validPublicValue("yandex_metrika_id", 98765432)).toBeNull();
    expect(validPublicValue("google_analytics_id", "g-abc12345")).toBeNull();
  });
});

describe("getSiteIntegrations", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
  });

  it("reads public_integrations() with the anon key, cached under its tag", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://api.example.test/";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.NEXT_PUBLIC_YANDEX_METRICA_ID = "11111111";
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ google_analytics_id: "G-PANEL123" }), {
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { getSiteIntegrations } = await import("@/lib/site-integrations");

    const config = await getSiteIntegrations();
    expect(config.gaId).toBe("G-PANEL123");
    // Not saved in the panel: the env fallback.
    expect(config.metrikaId).toBe("11111111");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit & { next?: { revalidate?: number; tags?: string[] } },
    ];
    expect(url).toBe(
      "https://api.example.test/rest/v1/rpc/public_integrations",
    );
    expect((init.headers as Record<string, string>).apikey).toBe("anon-key");
    expect(init.method ?? "GET").toBe("GET");
    expect(init.next?.tags).toEqual([SITE_INTEGRATIONS_TAG]);
    // Cached (keeps the pages static / ISR), never per request.
    expect(init.next?.revalidate).toBeGreaterThan(0);
    expect(init.cache).toBeUndefined();
  });

  it("falls back to the env when the backend fails or is not configured", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://api.example.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = "G-ENV12345";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not found", { status: 404 })),
    );
    let mod = await import("@/lib/site-integrations");
    expect((await mod.getSiteIntegrations()).gaId).toBe("G-ENV12345");

    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("connection refused");
      }),
    );
    mod = await import("@/lib/site-integrations");
    expect((await mod.getSiteIntegrations()).gaId).toBe("G-ENV12345");

    vi.resetModules();
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const never = vi.fn();
    vi.stubGlobal("fetch", never);
    mod = await import("@/lib/site-integrations");
    expect((await mod.getSiteIntegrations()).gaId).toBe("G-ENV12345");
    expect(never).not.toHaveBeenCalled();
  });
});

describe("serverIntegrationSecret", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    process.env = { ...saved };
    vi.unstubAllGlobals();
  });

  it("uses the env alone without the service-role key, asking nothing", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.GLM_API_KEY = " env-glm ";
    const never = vi.fn();
    vi.stubGlobal("fetch", never);
    const { serverIntegrationSecret } =
      await import("@/lib/server-integrations");
    expect(await serverIntegrationSecret("glm_api_key")).toBe("env-glm");
    expect(await serverIntegrationSecret("yandex_geocoder_key")).toBeNull();
    expect(never).not.toHaveBeenCalled();
  });

  it("prefers the panel's value, read as the service role, never cached by Next, remembered a minute", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://api.example.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    process.env.YANDEX_GEOCODER_API_KEY = "env-geocoder";
    let panelValue: string | null = "panel-geocoder";
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(panelValue), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { serverIntegrationSecret } =
      await import("@/lib/server-integrations");
    let t = 1_000;
    const now = () => t;

    expect(await serverIntegrationSecret("yandex_geocoder_key", now)).toBe(
      "panel-geocoder",
    );
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.example.test/rest/v1/rpc/integration_secret");
    expect(init.method).toBe("POST");
    expect(init.cache).toBe("no-store");
    expect((init.headers as Record<string, string>).apikey).toBe("service-key");
    expect(JSON.parse(String(init.body))).toEqual({
      p_name: "yandex_geocoder_key",
    });

    // Removed in the panel: the env fallback, once the minute is over.
    panelValue = null;
    t += 30_000;
    expect(await serverIntegrationSecret("yandex_geocoder_key", now)).toBe(
      "panel-geocoder",
    );
    t += 31_000;
    expect(await serverIntegrationSecret("yandex_geocoder_key", now)).toBe(
      "env-geocoder",
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

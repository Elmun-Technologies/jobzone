// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import CompaniesPage from "@/app/[locale]/companies/page";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCompanies } from "@/lib/data/companies";

vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createPublicClient: () => client }));

const area = {
  region: "Toshkent shahri",
  district: "Chilonzor",
  lat: 41.29,
  lng: 69.21,
};
let selectedArea: typeof area | null = null;
vi.mock("@/lib/local-area-server", () => ({
  readLocalArea: async () => selectedArea,
}));
vi.mock("@/components/geo/local-area-picker", () => ({
  LocalAreaPicker: () => "Area picker",
}));
vi.mock("@/components/companies/company-card", () => ({
  CompanyCard: ({ company }: { company: { name: string } }) => company.name,
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: () => {},
}));
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));
const requests: { url: URL; body: unknown }[] = [];
let missing = false;
const client = createClient("http://127.0.0.1:54321", "test", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      requests.push({
        url,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      });
      if (url.pathname.endsWith("/rpc/local_companies")) {
        if (missing)
          return Response.json(
            { code: "PGRST202", message: "RPC unavailable" },
            { status: 404 },
          );
        return Response.json([
          { id: "local", name: "Z local" },
          { id: "other", name: "A verified", is_verified: true },
        ]);
      }
      if (url.pathname.endsWith("/companies"))
        return Response.json([
          { id: "other", name: "A verified", is_verified: true },
        ]);
      if (url.pathname.endsWith("/job_feed"))
        return Response.json([
          { company_id: "other" },
          { company_id: "local" },
          { company_id: "local" },
        ]);
      throw new Error("Unexpected directory request");
    },
  },
});
beforeEach(() => {
  requests.length = 0;
  missing = false;
  selectedArea = null;
});

describe("regional company directory", () => {
  it("keeps personalized directory order out of structured data and the search form URL", async () => {
    const page = async (q?: string) =>
      renderToStaticMarkup(
        await CompaniesPage({
          params: Promise.resolve({ locale: "uz" }),
          searchParams: Promise.resolve({ q }),
        }),
      );
    expect(await page()).toContain('"@type":"ItemList"');
    selectedArea = area;
    const personalized = await page();
    expect(personalized).toContain("Area picker");
    expect(personalized).not.toContain('"@type":"ItemList"');
    expect(personalized).not.toContain(area.district);
    const searched = await page(" Alpha ");
    expect(searched).toContain('action="/uz/companies"');
    expect(searched).toContain('value="Alpha"');
    expect(requests.at(-2)?.url.searchParams.get("name")).toBe("ilike.%Alpha%");
  });
  it("applies name search and a bounded limit to the whole locally ordered directory", async () => {
    const companies = await getCompanies({ q: " 100%_O'quv ", area });
    expect(companies.map((c) => [c.id, c.openJobs])).toEqual([
      ["local", 2],
      ["other", 1],
    ]);
    const { url, body } = requests[0];
    expect(url.pathname).toBe("/rest/v1/rpc/local_companies");
    expect(body).toEqual({
      p_region: area.region,
      p_district: area.district,
      p_lat: area.lat,
      p_lng: area.lng,
    });
    expect(url.searchParams.get("name")).toBe("ilike.%100\\%\\_O_quv%");
    expect(url.searchParams.get("limit")).toBe("48");
    for (const field of [
      "order",
      "blocked_at",
      "region",
      "district",
      "p_lat",
      "p_lng",
    ])
      expect(url.searchParams.has(field)).toBe(false);
    expect(requests[1].url.searchParams.get("company_id")).toBe(
      "in.(local,other)",
    );
    expect(requests[1].url.searchParams.get("status")).toBe("eq.open");
  });
  it("keeps the public verified-first feed when the area is cleared", async () => {
    await getCompanies({ area });
    await getCompanies({ area: null });
    const national = requests[2].url;
    expect(national.pathname).toBe("/rest/v1/companies");
    expect(national.searchParams.get("blocked_at")).toBe("is.null");
    expect(national.searchParams.get("order")).toBe(
      "is_verified.desc,name.asc",
    );
  });
  it("retains the name filter and blocked-company exclusion if the RPC is absent", async () => {
    missing = true;
    const companies = await getCompanies({ area, q: "  Alpha ", limit: 3 });
    expect(companies.map((c) => c.id)).toEqual(["other"]);
    expect(requests[0].url.pathname).toBe("/rest/v1/rpc/local_companies");
    const fallback = requests[1].url;
    expect(fallback.pathname).toBe("/rest/v1/companies");
    expect(fallback.searchParams.get("name")).toBe("ilike.%Alpha%");
    expect(fallback.searchParams.get("blocked_at")).toBe("is.null");
    expect(fallback.searchParams.get("limit")).toBe("3");
  });
});

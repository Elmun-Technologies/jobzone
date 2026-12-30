import { describe, expect, it, vi } from "vitest";

import type { JobQuery } from "@/lib/data/types";

vi.mock("@/lib/data/categories", () => ({ getCategories: async () => [] }));
vi.mock("@/lib/data/companies", () => ({
  getSitemapCompanies: async () => [],
}));
vi.mock("@/lib/data/subscriptions", () => ({
  getSubscriptionSettings: async () => ({ enabled: false }),
}));
// No-experience work: 40 open in the country, 5 in Samarqand, 2 in Buxoro.
// Rotational work: none. Everything else: one vacancy, nowhere in particular.
vi.mock("@/lib/data/jobs", () => ({
  getAllJobsForSitemap: async () => [],
  getPublicJobCount: async (q: JobQuery) => {
    if (q.jobType === "rotational") return 0;
    if (q.experienceLevel === "entry") {
      if (!q.region) return 40;
      return q.region === "Samarqand" ? 5 : q.region === "Buxoro" ? 2 : 0;
    }
    return q.region ? 0 : 1;
  },
}));

import sitemap from "@/app/sitemap";

const paths = async () =>
  (await sitemap())
    .map((e) => new URL(e.url).pathname)
    .filter((p) => p.includes("/toplam/"));

describe("sitemap: collections", () => {
  it("lists a collection with vacancies, in Uzbek with locale alternates", async () => {
    const entry = (await sitemap()).find((e) =>
      e.url.endsWith("/uz/toplam/tajribasiz"),
    );
    expect(entry).toBeDefined();
    expect(Object.keys(entry?.alternates?.languages ?? {}).sort()).toEqual([
      "en",
      "ru",
      "uz",
    ]);
  });

  it("lists a region page only with enough vacancies to be indexed", async () => {
    const list = await paths();
    expect(list).toContain("/uz/toplam/tajribasiz/samarqand");
    expect(list).not.toContain("/uz/toplam/tajribasiz/buxoro");
  });

  it("leaves out a collection with nothing open", async () => {
    const list = await paths();
    expect(list.some((p) => p.includes("/toplam/vahta"))).toBe(false);
    expect(list).toContain("/uz/toplam/yarim-stavka");
  });
});

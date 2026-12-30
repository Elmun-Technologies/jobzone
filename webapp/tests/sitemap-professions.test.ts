import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/categories", () => ({ getCategories: async () => [] }));
vi.mock("@/lib/data/companies", () => ({
  getSitemapCompanies: async () => [],
}));
vi.mock("@/lib/data/subscriptions", () => ({
  getSubscriptionSettings: async () => ({ enabled: false }),
}));
vi.mock("@/lib/data/jobs", () => ({
  getAllJobsForSitemap: async () => [],
  getPublicJobCount: async () => 0,
}));
// Cashiers: 12 open, 4 in Samarqand, 2 in Buxoro. Drivers: none.
vi.mock("@/lib/data/professions", () => ({
  getProfessionTallies: async () => ({
    kassir: { total: 12, regions: { Samarqand: 4, Buxoro: 2 } },
    haydovchi: { total: 0, regions: {} },
  }),
}));

import sitemap from "@/app/sitemap";

const paths = async () =>
  (await sitemap())
    .map((e) => new URL(e.url).pathname)
    .filter((p) => p.includes("/kasb/"));

describe("sitemap: professions", () => {
  it("lists a profession with vacancies, and its busy regions only", async () => {
    const list = await paths();
    expect(list).toContain("/uz/kasb/kassir");
    expect(list).toContain("/uz/kasb/kassir/samarqand");
    expect(list).not.toContain("/uz/kasb/kassir/buxoro");
  });

  it("leaves out a profession with nothing open or no tally", async () => {
    const list = await paths();
    expect(list.some((p) => p.includes("/kasb/haydovchi"))).toBe(false);
    expect(list.some((p) => p.includes("/kasb/oshpaz"))).toBe(false);
  });
});

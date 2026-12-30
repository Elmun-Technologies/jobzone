import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ enabled: false }));

vi.mock("@/lib/data/categories", () => ({ getCategories: async () => [] }));
vi.mock("@/lib/data/companies", () => ({
  getSitemapCompanies: async () => [],
}));
vi.mock("@/lib/data/jobs", () => ({
  getAllJobsForSitemap: async () => [],
  getPublicJobCount: async () => 0,
}));
vi.mock("@/lib/data/subscriptions", () => ({
  getSubscriptionSettings: async () => ({ ...settings }),
}));

import sitemap from "@/app/sitemap";

const tariffUrls = async () =>
  (await sitemap()).map((e) => e.url).filter((u) => u.endsWith("/tariflar"));

describe("sitemap: /tariflar", () => {
  beforeEach(() => {
    settings.enabled = false;
  });

  it("is left out while subscriptions are off (the page is noindex then)", async () => {
    expect(await tariffUrls()).toEqual([]);
  });

  it("is listed once, with its locale alternates, while they are on", async () => {
    settings.enabled = true;
    const entries = (await sitemap()).filter((e) =>
      e.url.endsWith("/tariflar"),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].url).toMatch(/\/uz\/tariflar$/);
    expect(Object.keys(entries[0].alternates?.languages ?? {}).sort()).toEqual([
      "en",
      "ru",
      "uz",
    ]);
  });
});

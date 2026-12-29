import { describe, expect, it, vi } from "vitest";

const openJob = (id: string, companyId: string) => ({
  id,
  companyId,
  postedAt: "2026-12-01T00:00:00Z",
  categoryName: null,
  city: null,
  region: null,
  district: null,
  salaryPeriod: "month",
});

vi.mock("@/lib/data/categories", () => ({ getCategories: async () => [] }));
vi.mock("@/lib/data/companies", () => ({
  getSitemapCompanies: async () => [
    { id: "employer", hasAbout: false, isImportSource: false },
    { id: "channel", hasAbout: true, isImportSource: true },
    { id: "bare", hasAbout: false, isImportSource: false },
  ],
}));
vi.mock("@/lib/data/jobs", () => ({
  getAllJobsForSitemap: async () => [
    openJob("job-1", "employer"),
    openJob("job-2", "channel"),
  ],
}));
vi.mock("@/lib/data/subscriptions", () => ({
  getSubscriptionSettings: async () => ({ enabled: false }),
}));

import sitemap from "@/app/sitemap";

describe("sitemap: companies", () => {
  it("lists hiring employers, not import channels, and keeps every vacancy", async () => {
    const paths = (await sitemap()).map((e) => new URL(e.url).pathname);
    expect(paths.filter((p) => p.startsWith("/uz/companies/"))).toEqual([
      "/uz/companies/employer",
    ]);
    expect(paths).toContain("/uz/jobs/job-1");
    expect(paths).toContain("/uz/jobs/job-2");
  });
});

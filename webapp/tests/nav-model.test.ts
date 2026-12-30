import { describe, expect, it } from "vitest";
import { isNavItemActive, navModel } from "@/components/layout/nav-model";

describe("mobile navigation active links", () => {
  it("does not mark the employer dashboard active on nested pages", () => {
    expect(isNavItemActive("/employer/jobs/123", "/employer")).toBe(false);
    expect(isNavItemActive("/employer/jobs/123", "/employer/jobs")).toBe(true);
    expect(isNavItemActive("/employer", "/employer")).toBe(true);
  });
  it("matches complete path segments rather than prefixes", () => {
    expect(isNavItemActive("/jobs/123", "/jobs")).toBe(true);
    expect(isNavItemActive("/jobs-other", "/jobs")).toBe(false);
    expect(isNavItemActive("/jobs", "/")).toBe(false);
  });
});

describe("seeker navigation", () => {
  const hrefs = (employer: boolean) =>
    navModel("/", employer, employer).links.map((l) => l.href);
  it("leads with the map and leaves the employer side out", () => {
    expect(hrefs(false)[0]).toBe("/explore");
    expect(hrefs(false)).not.toContain("/employer");
  });
  it("keeps the way back for somebody who already hires here", () => {
    expect(hrefs(true)).toContain("/employer");
  });
});

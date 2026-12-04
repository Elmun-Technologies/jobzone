import { describe, expect, it } from "vitest";
import { isNavItemActive } from "@/components/layout/nav-model";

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

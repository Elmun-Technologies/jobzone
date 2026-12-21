import { describe, it, expect } from "vitest";
import { hasFacet, savedFilters } from "@/lib/saved-filters";
import { planAdvice } from "@/lib/plan-advice";
import { toPlan } from "@/lib/subscriptions";
describe("usage and saved search", () => {
  it("ignores tracking and saves coarse location with the actual facets", () => {
    const f = savedFilters({
      near: "41.31332,69.21427",
      r: "5",
      region: "Buxoro",
      salaryMin: "4000000",
      jobType: "full_time",
      night: "1",
      verified: "1",
      category: "Sales",
      view: "grid",
      sort: "salary",
      utm_source: "test",
      redirect: "https://example.com",
    });
    expect(f).toEqual({
      near: "41.315,69.215",
      r: "5",
      region: "Buxoro",
      salaryMin: "4000000",
      jobType: "full_time",
      night: "1",
      verified: "1",
      category: "Sales",
      view: "grid",
      sort: "salary",
    });
    expect(hasFacet(f)).toBe(true);
    expect(hasFacet({ view: "grid" })).toBe(false);
  });
  it("only suggests an affordable useful plan when usage warrants it", () => {
    const plan = (rank: number, price: number, limit: number) =>
      toPlan({
        rank,
        code: String(rank),
        price_uzs: price,
        duration_days: 30,
        entitlements: { saved_searches: limit },
      });
    const plans = [
      plan(0, 0, 5),
      plan(1, 10000, 5),
      plan(2, 30000, 50),
      plan(3, 20000, 10),
    ];
    expect(planAdvice(plans, null, 3)).toBeNull();
    expect(planAdvice(plans, null, 4)?.best.code).toBe("3");
    expect(planAdvice(plans, "3", 10)).toBeNull();
  });
});
import { hiringReturn } from "@/lib/plan-advice";
it("uses the term cost once and allows a negative ROI", () => {
  expect(hiringReturn(200000, "2", "150000")).toEqual({ net: 100000, roi: 50 });
  expect(hiringReturn(200000, "1", "100000")).toEqual({
    net: -100000,
    roi: -50,
  });
  expect(hiringReturn(0, "1", "100")).toBeNull();
  expect(hiringReturn(200000, "1", "")).toBeNull();
  expect(hiringReturn(200000, "1e9", "100")).toBeNull();
});

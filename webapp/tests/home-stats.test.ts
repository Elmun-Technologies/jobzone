import { describe, expect, it } from "vitest";

import { pickFreshStat } from "@/lib/home-stats";

const base = {
  total: 2011,
  today: 120,
  hiringCompanies: 340,
  activeRegions: 14,
};

describe("pickFreshStat", () => {
  it("shows the 24-hour count while it is a small share of the total", () => {
    expect(pickFreshStat(base)).toEqual({ kind: "today", value: 120 });
  });

  it("swaps it for hiring companies when nearly everything is from today", () => {
    expect(pickFreshStat({ ...base, today: 2011 })).toEqual({
      kind: "companies",
      value: 340,
    });
    // 90 % is already too much.
    expect(pickFreshStat({ ...base, total: 1000, today: 900 })).toEqual({
      kind: "companies",
      value: 340,
    });
    expect(pickFreshStat({ ...base, total: 1000, today: 899 })).toEqual({
      kind: "today",
      value: 899,
    });
  });

  it("swaps it when the 24-hour count is missing (a failed read is 0)", () => {
    expect(pickFreshStat({ ...base, today: 0 })).toEqual({
      kind: "companies",
      value: 340,
    });
  });

  it("falls back to regions, then to nothing", () => {
    expect(pickFreshStat({ ...base, today: 0, hiringCompanies: 0 })).toEqual({
      kind: "regions",
      value: 14,
    });
    expect(
      pickFreshStat({
        total: 0,
        today: 0,
        hiringCompanies: 0,
        activeRegions: 0,
      }),
    ).toBeNull();
  });

  it("never shows more added today than there are open", () => {
    expect(pickFreshStat({ ...base, total: 100, today: 150 })).toEqual({
      kind: "companies",
      value: 340,
    });
  });
});

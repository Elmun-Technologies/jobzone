import { describe, expect, it } from "vitest";

import {
  bumpInterest,
  forYouScore,
  interestAt,
  rankForYou,
  seededUniform,
} from "@/lib/for-you";

// Same fixtures and expected orders as test/feed/for_you_test.dart — the two
// apps must rank identically.
const now = Date.UTC(2026, 11, 6, 12);
const H = 3_600_000;
const items = [
  {
    id: "a",
    category: "Haydovchi",
    km: 1,
    postedAtMs: now - 2 * H,
    hasSalary: true,
  },
  {
    id: "b",
    category: "Haydovchi",
    km: 12,
    postedAtMs: now - 50 * H,
    hasSalary: true,
  },
  { id: "c", category: "Haydovchi", km: 3, postedAtMs: now - 10 * H },
  {
    id: "d",
    category: "Oshpaz",
    km: 2,
    postedAtMs: now - 5 * H,
    hasSalary: true,
  },
  { id: "e", category: "Oshpaz", km: null, postedAtMs: now - 100 * H },
  {
    id: "f",
    category: "Qurilish",
    km: 25,
    postedAtMs: now - 1 * H,
    hasSalary: true,
  },
  { id: "g", category: null, km: 4, postedAtMs: now - 30 * H },
  {
    id: "h",
    category: "Sotuvchi",
    km: 6,
    postedAtMs: now - 3 * H,
    hasSalary: true,
  },
];
const interests = {
  Haydovchi: { weight: 8, atMs: now - 2 * 86_400_000 },
  Oshpaz: { weight: -4, atMs: now },
};
const rank = (seed: number) =>
  rankForYou(items, { seed, interests, seen: new Set(["a"]), nowMs: now }).join(
    "",
  );

describe("for-you", () => {
  it("hash is stable across platforms", () => {
    expect(seededUniform(7, "job-42")).toBe(0.9783802713500336);
  });

  it("ranks the shared fixture identically to the app", () => {
    expect(rank(1)).toBe("cbhfgdae");
    expect(rank(3)).toBe("cbfdheag");
  });

  it("different visits can reorder", () => {
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(rank));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("caps a category at two in the head", () => {
    const head = rank(1).slice(0, 6).split("");
    const drivers = head.filter((id) => "abc".includes(id));
    expect(drivers.length).toBeLessThanOrEqual(2);
  });

  it("interest decays by half in 14 days", () => {
    const e = { weight: 4, atMs: now };
    expect(interestAt(e, now + 14 * 86_400_000)).toBeCloseTo(2);
    expect(bumpInterest(e, 3, now).weight).toBe(7);
  });

  it("seen recently and far away score lower", () => {
    const base = { id: "x", category: "Oshpaz", km: 1, postedAtMs: now };
    const s = forYouScore(base, {}, new Set(), now);
    expect(forYouScore(base, {}, new Set(["x"]), now)).toBeLessThan(s);
    expect(forYouScore({ ...base, km: 30 }, {}, new Set(), now)).toBeLessThan(
      s,
    );
  });
});

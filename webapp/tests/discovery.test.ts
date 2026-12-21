import { beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "@/lib/analytics/track";
import type { Job } from "@/lib/data/types";
import {
  drawJobs,
  eligibleJobs,
  inDrawOrder,
  DRAW_SIZE,
  PREVIEW,
} from "@/lib/discovery";
import { rankForYou } from "@/lib/for-you";
import { nextSeed, writeSeen, recentDraws } from "@/lib/interests";

const nowMs = Date.UTC(2026, 1, 1);
const options = {
  seed: 1,
  nowMs,
  interests: {},
  seen: new Set<string>(),
  previous: new Set<string>(),
};
const jobs = Array.from(
  { length: 24 },
  (_, i) =>
    ({
      id: "j" + i,
      companyId: "c" + (i % 9),
      companyName: "Office",
      categoryName: "t" + (i % 7),
      status: "open",
      salaryMin: null,
      salaryMax: null,
    }) as Job,
);

beforeEach(() => {
  localStorage.clear();
});
describe("home discovery", () => {
  it("diversifies employers before filling the remaining slots", () => {
    const items = jobs.map((j, i) => ({
      id: j.id,
      companyKey: i < 12 ? "A" : j.companyId,
      category: i < 12 ? "A" : j.categoryName,
    }));
    const order = rankForYou([...items, ...items], options);
    expect(order).toHaveLength(24);
    const first = order
      .slice(0, 6)
      .map((id) => items.find((j) => j.id === id)!);
    expect(new Set(first.map((j) => j.companyKey)).size).toBe(6);
    expect(
      rankForYou(
        items.map((j) => ({ ...j, companyKey: "one", category: "one" })),
        options,
      ),
    ).toHaveLength(24);
  });
  it("never repeats any of the previous nine across both surfaces when there is enough inventory", () => {
    const first = drawJobs(jobs, null, options).order.slice(0, DRAW_SIZE);
    const previous = new Set(first);
    for (const surface of ["hero", "grid"] as const) {
      const next = drawJobs(
        jobs,
        null,
        { ...options, previous, seed: 2 },
        surface,
      ).order;
      expect(next.slice(0, DRAW_SIZE).filter((id) => previous.has(id))).toEqual(
        [],
      );
      expect(new Set(next).size).toBe(jobs.length);
    }
  });
  it("prioritizes the requested surface when there is only one fresh alternative", () => {
    for (let size = 4; size <= 10; size++) {
      const pool = jobs.slice(0, size);
      const shown = pool.slice(0, DRAW_SIZE);
      const previous = new Set(
        (size > DRAW_SIZE ? shown : shown.slice(PREVIEW)).map((j) => j.id),
      );
      const next = drawJobs(pool, null, { ...options, previous }, "grid");
      expect(previous.has(next.order[PREVIEW])).toBe(false);
    }
  });
  it("removes expired, closed, archived, applied and duplicate entries, keeping survivors in their order", () => {
    const old = drawJobs(jobs, null, options);
    const excluded = new Set([old.order[0], old.order[3]]);
    const pool = eligibleJobs(
      [
        ...jobs,
        jobs[3],
        { ...jobs[0], id: "expired", expiresAt: new Date(nowMs).toISOString() },
        { ...jobs[1], id: "closed", status: "closed" },
      ],
      excluded,
      nowMs,
    );
    expect(inDrawOrder(pool, old).map((j) => j.id)).toEqual(
      old.order.filter((id) => !excluded.has(id)),
    );
  });
  it("recovers from corrupt storage and bounds previous draws", () => {
    localStorage.setItem("yolla.feedSeen", '[[],[1,[null]],"bad"]');
    expect(recentDraws().seen.size).toEqual(0);
    for (const id of ["a", "b", "c", "d"]) writeSeen(nextSeed(), [id]);
    expect([...recentDraws().seen]).toEqual(["b", "c", "d"]);
    expect([...recentDraws().previous]).toEqual(["d"]);
  });
  it("continues rotating if localStorage is denied", () => {
    const get = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw Error("private");
      });
    try {
      const a = nextSeed();
      expect(nextSeed()).toBeGreaterThan(a);
      expect(recentDraws().seen.size).toBe(0);
    } finally {
      get.mockRestore();
    }
  });
  it("sends events only while consent is granted even with an existing SDK", () => {
    const gtag = vi.fn();
    vi.stubGlobal("gtag", gtag);
    try {
      document.cookie = "yolla_consent=denied; Path=/";
      track("discovery_refresh", { surface: "hero" });
      document.cookie = "yolla_consent=granted; Path=/";
      track("discovery_open", { surface: "grid", position: 2 });
      document.cookie = "yolla_consent=; Max-Age=0; Path=/";
      track("discovery_refresh");
      expect(gtag).toHaveBeenCalledExactlyOnceWith("event", "discovery_open", {
        surface: "grid",
        position: 2,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

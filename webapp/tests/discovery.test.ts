import { beforeEach, describe, expect, it, vi } from "vitest";
import { onPublicEvent, track } from "@/lib/analytics/track";
import type { Job } from "@/lib/data/types";
import {
  drawJobs,
  eligibleJobs,
  inDrawOrder,
  DRAW_SIZE,
  PREVIEW,
} from "@/lib/discovery";
import { rankForYou } from "@/lib/for-you";
import {
  nextSeed,
  writeSeen,
  recentDraws,
  recordInterest,
  readInterests,
} from "@/lib/interests";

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
  it("sends events only while consent is granted even with a mounted listener", () => {
    const send = vi.fn();
    const unsubscribe = onPublicEvent(send);
    try {
      document.cookie = "yolla_consent=denied; Path=/";
      track("discovery_refresh", { surface: "hero" });
      document.cookie = "yolla_consent=granted; Path=/";
      track("discovery_open", { surface: "grid", position: 2 });
      document.cookie = "yolla_consent=; Max-Age=0; Path=/";
      track("discovery_refresh");
      expect(send).toHaveBeenCalledExactlyOnceWith("discovery_open", {
        surface: "grid",
        position: 2,
      });
    } finally {
      unsubscribe();
    }
  });
});

describe("rotating recommendations within a local area", () => {
  const area = {
    region: "Toshkent shahri",
    district: "Chilonzor",
    lat: 41.29,
    lng: 69.21,
  };
  const local = [
    { ...jobs[0], id: "close", lat: area.lat, lng: area.lng },
    {
      ...jobs[1],
      id: "district",
      region: area.region,
      district: area.district,
    },
    { ...jobs[2], id: "nearby", lat: 41.39, lng: 69.21 },
    { ...jobs[3], id: "region", region: area.region, district: "Mirobod" },
  ];
  it.each(["hero", "grid"] as const)(
    "keeps district, nearby and regional results before distant ones on every %s refresh",
    (surface) => {
      const previous = new Set(local.map((j) => j.id));
      for (let seed = 1; seed < 9; seed++) {
        const draw = drawJobs(
          [...jobs, ...local],
          null,
          { ...options, area, seed, previous, seen: previous },
          surface,
        );
        expect(draw.order.slice(0, 4)).toEqual([
          "close",
          "district",
          "nearby",
          "region",
        ]);
        expect(new Set(draw.order).size).toBe(jobs.length + 4);
      }
    },
  );
  it("still rotates unseen jobs inside a large local pool", () => {
    const candidates = jobs.map((job) => ({
      ...job,
      region: area.region,
      district: area.district,
    }));
    const pool = [
      ...candidates,
      { ...jobs[0], id: "distant", region: "Andijon" },
    ];
    const previous = new Set(
      drawJobs(pool, null, { ...options, area }).order.slice(0, DRAW_SIZE),
    );
    const refreshed = drawJobs(
      pool,
      null,
      { ...options, area, seed: 2, previous },
      "grid",
    ).order;
    expect(refreshed.slice(0, DRAW_SIZE).some((id) => previous.has(id))).toBe(
      false,
    );
    expect(refreshed.at(-1)).toBe("distant");
  });
});

it("isolates job interests and seen ids between accounts and guest sessions", () => {
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem(
    "yolla.interests",
    JSON.stringify({ Secret: [5, Date.now()] }),
  );
  recordInterest("Transport", 3, "first");
  writeSeen(9, ["delivery"], "first");
  expect(readInterests("first").Transport.weight).toBe(3);
  expect([...recentDraws("first").seen]).toEqual(["delivery"]);
  for (const owner of ["second", null]) {
    expect(readInterests(owner)).toEqual({});
    expect(recentDraws(owner).seen.size).toBe(0);
  }
});

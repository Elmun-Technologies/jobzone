import { describe, expect, it } from "vitest";

import { feedSlices, leadingTrades, randomCut } from "@/lib/discovery-pool";

const nowMs = Date.UTC(2026, 11, 30);
const at = (weight: number, atMs = nowMs) => ({ weight, atMs });

describe("feed slices", () => {
  it("samples this week and the whole feed for a stranger", () => {
    const slices = feedSlices({ area: null, home: null, interests: {}, nowMs });
    expect(slices).toHaveLength(2);
    expect(slices[0].days).toBe(7);
    expect(slices[1].days).toBeUndefined();
  });

  it("adds the trades somebody looks at, strongest first, and drops faded ones", () => {
    const interests = {
      Sales: at(2),
      Drivers: at(6),
      Cleaning: at(3),
      Security: at(3, nowMs - 365 * 86_400_000),
    };
    expect(leadingTrades(interests, nowMs)).toEqual(["Drivers", "Cleaning"]);
    const slices = feedSlices({ area: null, home: null, interests, nowMs });
    expect(slices.map((s) => s.category).filter(Boolean)).toEqual([
      "Drivers",
      "Cleaning",
    ]);
  });

  it("stays in the chosen region and sends only a coarse square around home", () => {
    const area = { region: "Buxoro", district: null, lat: null, lng: null };
    const near = (lat: number, lng: number) =>
      feedSlices({ area, home: { lat, lng }, interests: {}, nowMs });
    const slices = near(39.7712, 64.4211);
    expect(slices.slice(0, 2).every((s) => s.region === "Buxoro")).toBe(true);
    expect(slices[2].box).toEqual(near(39.7708, 64.4207)[2].box);
  });
});

describe("randomCut", () => {
  it("reads towards the longer side, so a cut at either end finds rows", () => {
    expect(randomCut(() => 0)).toEqual({
      from: "00000000-0000-4000-8000-000000000000",
      up: true,
    });
    expect(randomCut(() => 0.999999999)).toEqual({
      from: "fffffffb-0000-4000-8000-000000000000",
      up: false,
    });
    expect(randomCut(() => 0.5).up).toBe(false);
  });
});

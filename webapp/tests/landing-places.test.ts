import { describe, expect, it } from "vitest";

import {
  landingPlaces,
  regionOfJob,
  type PlacedJob,
} from "@/lib/landing-places";
import { landingRobots } from "@/lib/seo";

const job = (over: Partial<PlacedJob>): PlacedJob => ({
  postedAt: "2026-12-01T00:00:00Z",
  categoryName: "Qurilish",
  city: null,
  region: null,
  district: null,
  ...over,
});

describe("regionOfJob", () => {
  it("places a vacancy by region, district or typed city", () => {
    expect(regionOfJob(job({ region: "Sirdaryo" }))).toBe("Sirdaryo");
    expect(regionOfJob(job({ city: "Guliston" }))).toBe("Sirdaryo");
    expect(regionOfJob(job({ city: "Toshkent" }))).toBe("Toshkent shahri");
    expect(regionOfJob(job({ city: "Atlantida" }))).toBeNull();
  });
});

describe("landingPlaces", () => {
  it("lists only the trade × place pages that have a vacancy", () => {
    const places = landingPlaces([
      job({ city: "Guliston", postedAt: "2026-12-01T00:00:00Z" }),
      job({ city: "Guliston", postedAt: "2026-12-03T00:00:00Z" }),
      job({ categoryName: "Savdo", region: "Farg'ona" }),
      job({ categoryName: null, city: "Guliston" }),
    ]);
    expect([...places.keys()].sort()).toEqual([
      "Qurilish\nguliston",
      "Qurilish\nsirdaryo",
      "Savdo\nfargona",
    ]);
    // The freshest vacancy dates the page.
    expect(places.get("Qurilish\nguliston")).toBe("2026-12-03T00:00:00Z");
  });

  it("has nothing for an empty marketplace", () => {
    expect(landingPlaces([]).size).toBe(0);
  });
});

describe("landingRobots", () => {
  it("keeps an empty landing out of the index but follows its links", () => {
    expect(landingRobots(0)).toEqual({ index: false, follow: true });
    expect(landingRobots(3)).toBeUndefined();
  });
});

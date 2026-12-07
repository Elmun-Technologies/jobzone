import { describe, expect, it } from "vitest";

import {
  landingPlaces,
  regionOfJob,
  type PlacedJob,
} from "@/lib/landing-places";
import {
  companyIndexable,
  companyMetaDescription,
  landingRobots,
} from "@/lib/seo";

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

describe("company indexability", () => {
  it("indexes a company that is hiring or describes itself", () => {
    expect(companyIndexable(false, 0)).toBe(false);
    expect(companyIndexable(true, 0)).toBe(true);
    expect(companyIndexable(false, 2)).toBe(true);
  });

  it("turns the about text into a one-line description", () => {
    expect(companyMetaDescription(null)).toBeNull();
    expect(companyMetaDescription(" \n\t ")).toBeNull();
    expect(companyMetaDescription("Qurilish\n\nkompaniyasi")).toBe(
      "Qurilish kompaniyasi",
    );
    const long = companyMetaDescription("a ".repeat(200));
    expect(long?.length).toBeLessThanOrEqual(155);
    expect(long?.endsWith("…")).toBe(true);
  });
});

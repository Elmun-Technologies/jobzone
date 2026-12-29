import { describe, expect, it } from "vitest";

import {
  canonicalPlaceSlug,
  citySpellings,
  landingPlaces,
  MIN_LANDING_JOBS,
  placeNameBySlug,
  placesOfCategory,
  regionOfJob,
  type PlacedJob,
} from "@/lib/landing-places";
import {
  companyIndexable,
  landingRobots,
  metaDescription,
  socialMetadata,
} from "@/lib/seo";
import { slugify } from "@/lib/slug";
import { regionMatchValues, UZ_REGION_NAMES } from "@/lib/uz-districts";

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
    expect(places.get("Qurilish\nguliston")).toEqual({
      count: 2,
      lastmod: "2026-12-03T00:00:00Z",
    });
  });

  it("files every spelling of a place under one page", () => {
    const places = landingPlaces([
      job({ city: "toshkent", region: "Toshkent shahri" }),
      job({ city: "Тошкент", region: "Toshkent shahri" }),
      job({ city: "Toshkent shahar", region: "Toshkent shahri" }),
      job({ city: "Qo'qon shahri", region: "Farg'ona" }),
      job({ city: "Коканд", region: "Farg'ona" }),
    ]);
    expect(
      Object.fromEntries([...places].map(([k, v]) => [k, v.count])),
    ).toEqual({
      "Qurilish\ntoshkent-shahri": 3,
      "Qurilish\nfargona": 2,
      "Qurilish\nqoqon": 2,
    });
  });

  it("gives no page to a landmark or to work paid by the day", () => {
    const places = landingPlaces([
      job({ city: "Gorgaz chorrahasi", region: "Toshkent shahri" }),
      job({ city: "Guliston", salaryPeriod: "day" }),
    ]);
    expect([...places.keys()]).toEqual(["Qurilish\ntoshkent-shahri"]);
  });

  it("has nothing for an empty marketplace", () => {
    expect(landingPlaces([]).size).toBe(0);
  });
});

describe("canonicalPlaceSlug", () => {
  it("keeps every viloyat's own slug", () => {
    for (const region of UZ_REGION_NAMES)
      expect(canonicalPlaceSlug(slugify(region))).toBe(slugify(region));
  });

  it("reads other spellings, and tells the capital from what is around it", () => {
    expect(canonicalPlaceSlug("toshkent")).toBe("toshkent-shahri");
    expect(canonicalPlaceSlug("toshkent-sh")).toBe("toshkent-shahri");
    expect(canonicalPlaceSlug("buhara")).toBe("buxoro");
    expect(canonicalPlaceSlug("navoiy-shahar")).toBe("navoiy");
    expect(canonicalPlaceSlug("farg-ona")).toBe("fargona");
    expect(canonicalPlaceSlug("marg-ilon-shahri")).toBe("margilon");
    expect(canonicalPlaceSlug("toshkent-viloyati")).toBe("toshkent-viloyati");
    expect(canonicalPlaceSlug("toshkent-tumani")).toBeNull();
    expect(canonicalPlaceSlug("5-mkr")).toBeNull();
    expect(canonicalPlaceSlug("constructor")).toBeNull();
  });

  it("always leads to a named place whose slug is final", () => {
    for (const slug of [
      "almalyk",
      "karshi",
      "yunusobod-tumani",
      "tashkent",
      "chilanzar",
      "mirabad",
      "oxongaron-tumani",
      "shaxrisabz-tumani",
    ]) {
      const canonical = canonicalPlaceSlug(slug)!;
      expect(placeNameBySlug(canonical)).not.toBeNull();
      expect(canonicalPlaceSlug(canonical)).toBe(canonical);
    }
  });

  it("collects the feed's spellings of one town", () => {
    expect(citySpellings("qoqon", ["Qo'qon", "Коканд", "Quva"])).toEqual([
      "Qo'qon",
      "Коканд",
    ]);
  });
});

describe("placesOfCategory", () => {
  it("lists a trade's indexable places, busiest first", () => {
    const at = (count: number) => ({ count, lastmod: null });
    expect(
      placesOfCategory(
        [
          ["Qurilish\nqoqon", at(MIN_LANDING_JOBS)],
          ["Qurilish\ntoshkent-shahri", at(40)],
          ["Qurilish\nguliston", at(MIN_LANDING_JOBS - 1)],
          ["Savdo\nfargona", at(9)],
        ],
        "Qurilish",
      ),
    ).toEqual([
      { slug: "toshkent-shahri", name: "Toshkent shahri", count: 40 },
      { slug: "qoqon", name: "Qo'qon", count: MIN_LANDING_JOBS },
    ]);
  });
});

describe("Toshkent viloyati", () => {
  it("does not claim the capital's vacancies", () => {
    expect(regionMatchValues("Toshkent viloyati")).not.toContain("Toshkent");
    expect(regionMatchValues("Toshkent shahri")).toContain("Toshkent");
    expect(regionMatchValues("Toshkent viloyati")).toContain("Chirchiq");
  });
});

describe("landingRobots", () => {
  it("keeps an empty landing out of the index but follows its links", () => {
    expect(landingRobots(0)).toEqual({ index: false, follow: true });
    expect(landingRobots(3)).toBeUndefined();
    expect(landingRobots(2, 3)).toEqual({ index: false, follow: true });
    expect(landingRobots(3, 3)).toBeUndefined();
  });
});

describe("company indexability", () => {
  it("indexes a company that is hiring or describes itself", () => {
    expect(companyIndexable(false, 0)).toBe(false);
    expect(companyIndexable(true, 0)).toBe(true);
    expect(companyIndexable(false, 2)).toBe(true);
  });

  it("never indexes the card of an import channel", () => {
    expect(companyIndexable(false, 14, true)).toBe(false);
    expect(companyIndexable(true, 14, true)).toBe(false);
  });

  it("turns the about text into a one-line description", () => {
    expect(metaDescription(null)).toBeNull();
    expect(metaDescription(" \n\t ")).toBeNull();
    expect(metaDescription("Qurilish\n\nkompaniyasi")).toBe(
      "Qurilish kompaniyasi",
    );
    const long = metaDescription("a ".repeat(200));
    expect(long?.length).toBeLessThanOrEqual(155);
    expect(long?.endsWith("…")).toBe(true);
  });
});

describe("socialMetadata", () => {
  it("carries site name, locale, url and the site card for a page", () => {
    const m = socialMetadata("ru", "ish/savdo", "T", "D");
    expect(m.openGraph).toMatchObject({
      siteName: "Yolla",
      title: "T",
      description: "D",
      locale: "ru_RU",
      alternateLocale: ["uz_UZ", "en_US"],
      url: expect.stringMatching(/\/ru\/ish\/savdo$/),
      images: [expect.objectContaining({ url: "/ru/opengraph-image" })],
    });
    expect(m.twitter).toMatchObject({ title: "T", description: "D" });
  });

  it("names no image or url where a file or the page should decide", () => {
    // A key set to undefined would still shadow the image file's tags.
    const layout = socialMetadata("uz", null, "T", "D");
    expect(layout.openGraph).not.toHaveProperty("images");
    expect(layout.openGraph).not.toHaveProperty("url");
    expect(layout.twitter).not.toHaveProperty("images");
    const job = socialMetadata("uz", "jobs/1", "T", "D", { ownImage: true });
    expect(job.openGraph).not.toHaveProperty("images");
    expect(job.openGraph).toHaveProperty("url");
  });
});

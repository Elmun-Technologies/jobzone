import { describe, expect, it } from "vitest";

import { regionBySlug } from "@/lib/data/regions";
import { slugify } from "@/lib/slug";
import { UZ_REGION_NAMES } from "@/lib/uz-districts";

describe("regionBySlug", () => {
  it("resolves the slug every region page links its trade cards with", () => {
    // /hudud/[region] links each trade to /ish/[category]/${slugify(region)};
    // that page must recognise every one of them, or the card is a 404.
    for (const region of UZ_REGION_NAMES) {
      expect(regionBySlug(slugify(region))).toBe(region);
    }
  });

  it("knows the apostrophe and two-word names", () => {
    expect(regionBySlug("fargona")).toBe("Farg'ona");
    expect(regionBySlug("toshkent-shahri")).toBe("Toshkent shahri");
    expect(regionBySlug("sirdaryo")).toBe("Sirdaryo");
  });

  it("returns null for anything else", () => {
    expect(regionBySlug("yoq-joy")).toBeNull();
    expect(regionBySlug("")).toBeNull();
  });
});

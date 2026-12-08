import { describe, expect, it } from "vitest";

import { placeLabel } from "@/lib/place-label";
import { REGION_GUIDES, regionGuide } from "@/lib/region-guides";
import { withoutApostrophes } from "@/lib/search-term";
import { UZ_REGION_NAMES } from "@/lib/uz-districts";

const LOCS = ["uz", "ru", "en"] as const;

describe("region guides", () => {
  it("cover exactly the fourteen regions", () => {
    expect(Object.keys(REGION_GUIDES).sort()).toEqual(
      [...UZ_REGION_NAMES].sort(),
    );
  });

  it("are complete in every language, with matching list sizes", () => {
    for (const [region, guide] of Object.entries(REGION_GUIDES)) {
      for (const loc of LOCS) {
        const g = guide[loc];
        const at = `${region}/${loc}`;
        expect(g.summary.length, at).toBeGreaterThan(60);
        // Doubles as the meta description: keep it inside what results show.
        expect(g.summary.length, at).toBeLessThanOrEqual(175);
        expect(g.industries.length, at).toBeGreaterThanOrEqual(4);
        expect(g.places.length, at).toBeGreaterThanOrEqual(4);
        expect(g.industries.length, at).toBe(guide.uz.industries.length);
        expect(g.places.length, at).toBe(guide.uz.places.length);
        for (const text of [g.summary, ...g.industries, ...g.places]) {
          expect(text.trim(), at).toBe(text);
          expect(text, at).not.toMatch(/[{}]/);
          expect(text, at).not.toMatch(/\d/);
        }
      }
    }
  });

  it("name the region, so its meta description matches a search for it", () => {
    for (const [region, guide] of Object.entries(REGION_GUIDES)) {
      for (const loc of LOCS) {
        const { name } = placeLabel(loc, region);
        expect(
          withoutApostrophes(guide[loc].summary),
          `${region}/${loc}`,
        ).toContain(withoutApostrophes(name));
      }
    }
  });

  it("write Uzbek with the oʻ/gʻ and ʼ letters, not ASCII quotes", () => {
    for (const [region, guide] of Object.entries(REGION_GUIDES)) {
      const g = guide.uz;
      for (const text of [g.summary, ...g.industries, ...g.places]) {
        expect(text, region).not.toMatch(/['‘’`]/);
      }
    }
  });

  it("are distinct from region to region", () => {
    const summaries = Object.values(REGION_GUIDES).map((g) => g.ru.summary);
    expect(new Set(summaries).size).toBe(summaries.length);
  });

  it("resolve by key, fall back to Uzbek, and skip unknown places", () => {
    expect(regionGuide("en", "Farg'ona")?.places).toContain("Margilan");
    expect(regionGuide("de", "Navoiy")).toBe(REGION_GUIDES.Navoiy.uz);
    expect(regionGuide("uz", "Atlantis")).toBeNull();
    expect(regionGuide("uz", undefined)).toBeNull();
  });
});

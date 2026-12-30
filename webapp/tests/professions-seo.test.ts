import { describe, expect, it } from "vitest";

import {
  PROFESSIONS_SEO,
  professionBySlug,
  professionLabel,
  professionMatches,
  professionNames,
  professionPath,
  professionWord,
} from "@/lib/professions-seo";
import { foldJobSearch } from "@/lib/search-term";

describe("professions", () => {
  it("has unique, URL-safe slugs", () => {
    const slugs = PROFESSIONS_SEO.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("searches one folded word, the way /jobs?q= does", () => {
    for (const p of PROFESSIONS_SEO) {
      expect(professionWord(p)).toBe(p.q);
      expect(professionWord(p)).toMatch(/^[a-z]+$/);
    }
  });

  it("names each profession in every language", () => {
    for (const p of PROFESSIONS_SEO) {
      expect(p.uz && p.ru && p.ruGen && p.en).toBeTruthy();
      expect(professionNames(p, "uz").Name.charAt(0)).toMatch(/[A-ZʻO]/);
    }
    const kassir = professionBySlug("kassir")!;
    expect(professionNames(kassir, "en")).toEqual({
      name: "cashier",
      Name: "Cashier",
      gen: "кассира",
    });
    expect(professionLabel(kassir, "ru")).toBe("Кассир");
    expect(professionBySlug("nope")).toBeNull();
  });

  it("matches the folded search text, Cyrillic titles included", () => {
    const kassir = professionBySlug("kassir")!;
    // A Russian title folds to Latin, and the occupation group adds "kassir".
    expect(
      professionMatches(kassir, foldJobSearch("кассир в супермаркет")),
    ).toBe(true);
    expect(professionMatches(kassir, "oshpaz povar cook")).toBe(false);
  });

  it("builds country and region paths", () => {
    expect(professionPath("kassir")).toBe("kasb/kassir");
    expect(professionPath("kassir", "samarqand")).toBe("kasb/kassir/samarqand");
  });
});

import { describe, expect, it } from "vitest";

import { PLACE_NAMES, placeLabel, placeNameLabel } from "@/lib/place-label";
import { UZ_REGION_NAMES } from "@/lib/uz-districts";

describe("placeLabel", () => {
  it("names every viloyat in Russian and English", () => {
    for (const region of UZ_REGION_NAMES)
      expect(PLACE_NAMES, region).toHaveProperty([region]);
  });

  it("gives the Russian prepositional form after «в»", () => {
    expect(placeLabel("ru", "Toshkent shahri")).toEqual({
      name: "Ташкент",
      in: "Ташкенте",
    });
    expect(placeLabel("ru", "Toshkent viloyati").in).toBe(
      "Ташкентской области",
    );
  });

  it("matches any apostrophe and leaves Uzbek as stored", () => {
    expect(placeLabel("en", "Fargʻona").name).toBe("Fergana");
    expect(placeLabel("ru", "Qo‘qon").name).toBe("Коканд");
    expect(placeLabel("uz", "Toshkent")).toEqual({
      name: "Toshkent",
      in: "Toshkent",
    });
  });

  it("shows an unknown place as stored", () => {
    expect(placeLabel("ru", "Chilonzor")).toEqual({
      name: "Chilonzor",
      in: "Chilonzor",
    });
    expect(placeNameLabel("en", null)).toBeNull();
  });
});

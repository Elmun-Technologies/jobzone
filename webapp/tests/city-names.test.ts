import { describe, expect, it } from "vitest";

import { cityNames } from "@/lib/city-names";

describe("cityNames", () => {
  it("finds a town however the vacancy or the link writes it", () => {
    const all = ["Tashkent", "Toshkent", "Toshkent shahri"];
    for (const name of all) expect(cityNames(name)).toEqual(all);
  });

  it("keeps the region around Tashkent and unknown towns apart", () => {
    expect(cityNames("Toshkent")).not.toContain("Toshkent viloyati");
    expect(cityNames("Chilonzor")).toEqual(["Chilonzor"]);
  });
});

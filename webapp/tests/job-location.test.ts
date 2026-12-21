import { describe, expect, it } from "vitest";

import { locationText } from "@/lib/format";
import { formatJobLocation, isHomeCountry } from "@/lib/job-location";

import { makeJob } from "./fixtures";

describe("isHomeCountry", () => {
  it.each([
    "Uzbekistan",
    "uzbekistan",
    "Oʻzbekiston",
    "O'zbekiston",
    "O‘zbekiston",
    "Ozbekiston",
    "Узбекистан",
    "Ўзбекистон",
    "UZ",
    " Uzbekistan ",
  ])("recognises %s", (c) => {
    expect(isHomeCountry(c)).toBe(true);
  });

  it.each([null, undefined, "", "Russia", "Rossiya", "Qozogʻiston", "Korea"])(
    "does not take %s for Uzbekistan",
    (c) => {
      expect(isHomeCountry(c)).toBe(false);
    },
  );
});

describe("formatJobLocation", () => {
  it("drops Uzbekistan in every spelling", () => {
    expect(formatJobLocation("Sergeli", "Uzbekistan")).toBe("Sergeli");
    expect(formatJobLocation("Sergeli", "Oʻzbekiston")).toBe("Sergeli");
    expect(formatJobLocation("Сергели", "Узбекистан")).toBe("Сергели");
  });

  it("keeps a foreign country", () => {
    expect(formatJobLocation("Moskva", "Rossiya")).toBe("Moskva, Rossiya");
    expect(formatJobLocation("Seoul", "Korea")).toBe("Seoul, Korea");
  });

  it("puts no separator before or after a missing part", () => {
    expect(formatJobLocation(null, "Uzbekistan")).toBe("");
    expect(formatJobLocation(null, "Rossiya")).toBe("Rossiya");
    expect(formatJobLocation("", "")).toBe("");
    expect(formatJobLocation("Sergeli", null)).toBe("Sergeli");
    expect(formatJobLocation(undefined, undefined)).toBe("");
  });

  it("strips separators an imported city carries at its ends", () => {
    expect(formatJobLocation("· Sergeli", "Uzbekistan")).toBe("Sergeli");
    expect(formatJobLocation("Chilonzor, ", "Uzbekistan")).toBe("Chilonzor");
    expect(formatJobLocation(" — Yunusobod ·", null)).toBe("Yunusobod");
    expect(formatJobLocation(" · ", "Uzbekistan")).toBe("");
  });

  it("drops the home country typed into the city itself", () => {
    expect(formatJobLocation("Sergeli, Uzbekistan", "Uzbekistan")).toBe(
      "Sergeli",
    );
    expect(formatJobLocation("Sergeli, Oʻzbekiston", null)).toBe("Sergeli");
    expect(formatJobLocation("Uzbekistan", "Uzbekistan")).toBe("");
  });

  it("keeps commas that are part of the place", () => {
    expect(formatJobLocation("Toshkent, Sergeli", "Uzbekistan")).toBe(
      "Toshkent, Sergeli",
    );
  });

  it("shows a country repeated as the city once", () => {
    expect(formatJobLocation("Qozogʻiston", "Qozog'iston")).toBe("Qozogʻiston");
  });

  it("uses region and district when a city is omitted or contains only a separator or home country", () => {
    const area = {
      region: "Toshkent shahri",
      district: "Chilonzor",
      country: "UZ",
      city: null,
    };
    expect(locationText(area)).toBe("Chilonzor, Toshkent shahri");
    expect(locationText({ ...area, city: " · ", district: null })).toBe(
      "Toshkent shahri",
    );
    expect(locationText({ ...area, city: "Uzbekistan", region: null })).toBe(
      "Chilonzor",
    );
    expect(
      locationText({ ...area, district: "Бухоро", region: "Buxoro" }),
    ).toBe("Бухоро");
    expect(locationText({ ...area, city: "Toshkent" })).toBe("Toshkent");
    expect(locationText({ ...area, country: "Korea" })).toBe("Korea");
  });

  it("is what locationText gives a job", () => {
    const job = makeJob({ city: "Sergeli", country: "Uzbekistan" });
    expect(locationText(job)).toBe("Sergeli");
    expect(locationText(makeJob({ city: null, country: "Uzbekistan" }))).toBe(
      "",
    );
  });
});

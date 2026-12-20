import { describe, expect, it } from "vitest";
import {
  baseTiles,
  NIGHT_FILTER_CLASS,
  OSM_ATTRIBUTION,
  OSM_TILES,
} from "@/lib/map-tiles";

describe("baseTiles", () => {
  it("defaults to keyless OpenStreetMap tiles", () => {
    expect(baseTiles(false, {})).toEqual({
      url: OSM_TILES,
      attribution: OSM_ATTRIBUTION,
    });
  });

  it("never points at CARTO, which now requires a key", () => {
    expect(baseTiles(false, {}).url).not.toContain("carto");
    expect(baseTiles(true, {}).url).not.toContain("carto");
  });

  it("draws night as the same tiles through the CSS filter", () => {
    expect(baseTiles(true, {})).toEqual({
      url: OSM_TILES,
      attribution: OSM_ATTRIBUTION,
      className: NIGHT_FILTER_CLASS,
    });
  });

  it("takes a configured tile service, light and dark", () => {
    const env = {
      url: "https://tiles.example/{z}/{x}/{y}.png",
      darkUrl: "https://tiles.example/dark/{z}/{x}/{y}.png",
      attribution: "© Example",
    };
    expect(baseTiles(false, env)).toEqual({
      url: env.url,
      attribution: "© Example",
    });
    expect(baseTiles(true, env)).toEqual({
      url: env.darkUrl,
      attribution: "© Example",
    });
  });

  it("filters a configured light service at night when no dark one is set", () => {
    const t = baseTiles(true, { url: "https://tiles.example/{z}/{x}/{y}.png" });
    expect(t.className).toBe(NIGHT_FILTER_CLASS);
  });
});

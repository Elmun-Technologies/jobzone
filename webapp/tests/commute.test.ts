import { describe, expect, it } from "vitest";

import {
  applyCommute,
  boxAround,
  coarse,
  commuteBand,
  commuteBox,
  formatCommuteKm,
  parsePoint,
  sanitizeCommute,
  yandexRouteUrl,
} from "@/lib/commute";

// Same fixtures as test/commute/commute_test.dart — the two apps must agree.
const home = { lat: 41.3111, lng: 69.2797 };
const near = { id: "near", lat: 41.315, lng: 69.285 };
const mid = { id: "mid", lat: 41.35, lng: 69.3 };
const far = { id: "far", lat: 41.45, lng: 69.4 };
const pinless = { id: "pinless", lat: null, lng: null };

describe("commute", () => {
  it("snaps to the 0.005° grid", () => {
    expect(coarse({ lat: 41.31234, lng: 69.27891 })).toEqual({
      lat: 41.31,
      lng: 69.28,
    });
  });

  it("bands", () => {
    expect(commuteBand(3)).toBe("near");
    expect(commuteBand(7.5)).toBe("medium");
    expect(commuteBand(12)).toBe("far");
  });

  it("formats per locale", () => {
    expect(formatCommuteKm(3.24, "uz")).toBe("3,2\u00a0km");
    expect(formatCommuteKm(3.24, "ru")).toBe("3,2\u00a0км");
    expect(formatCommuteKm(3.24, "en")).toBe("3.2\u00a0km");
    expect(formatCommuteKm(0.42, "uz")).toBe("400\u00a0m");
    expect(formatCommuteKm(12.6, "en")).toBe("13\u00a0km");
  });

  it("parses points and rejects garbage", () => {
    expect(parsePoint("41.31,69.28")).toEqual({ lat: 41.31, lng: 69.28 });
    expect(parsePoint("91,10")).toBeNull();
    expect(parsePoint("x,y")).toBeNull();
    expect(parsePoint("1,2,3")).toBeNull();
  });

  it("box contains the radius", () => {
    const b = boxAround(home, 10);
    expect(home.lat + 0.089).toBeLessThanOrEqual(b.maxLat);
    expect(home.lng + 0.119).toBeLessThanOrEqual(b.maxLng);
  });

  it("box only when distance matters", () => {
    expect(commuteBox({})).toBeNull();
    expect(commuteBox({ radiusKm: 5 })).toBeNull();
    expect(commuteBox({ near: home })).toBeNull();
    expect(commuteBox({ near: home, sort: "nearest" })).not.toBeNull();
  });

  it("radius keeps jobs within it and drops pinless ones", () => {
    const out = applyCommute([far, pinless, mid, near], {
      near: home,
      radiusKm: 5,
    });
    expect(out.map((j) => j.id)).toEqual(["mid", "near"]);
  });

  it("nearest orders by distance, pinless last", () => {
    const out = applyCommute([far, pinless, mid, near], {
      near: home,
      sort: "nearest",
    });
    expect(out.map((j) => j.id)).toEqual(["near", "mid", "far", "pinless"]);
  });

  it("sanitizes untrusted input", () => {
    expect(sanitizeCommute({ near: "41.31,69.28", radiusKm: "5" })).toEqual({
      near: { lat: 41.31, lng: 69.28 },
      radiusKm: 5,
    });
    expect(sanitizeCommute({ near: "41.31,69.28", radiusKm: 7 })).toEqual({
      near: { lat: 41.31, lng: 69.28 },
    });
    expect(sanitizeCommute({ near: { lat: "x" }, radiusKm: 5 })).toEqual({});
    expect(sanitizeCommute({})).toEqual({});
  });

  it("sends only a 0.01° origin to Yandex and preserves the job destination", () => {
    expect(yandexRouteUrl(home, near)).toBe(
      "https://yandex.uz/maps/?rtext=41.31,69.28~41.315,69.285&rtt=mt",
    );
    expect(yandexRouteUrl({ lat: 41.31497, lng: 69.27613 }, near)).toContain(
      "rtext=41.31,69.28~41.315,69.285",
    );
    expect(yandexRouteUrl({ lat: -41.316, lng: -69.274 }, near)).toContain(
      "rtext=-41.32,-69.27~",
    );
  });
});

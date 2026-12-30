import { describe, expect, it } from "vitest";

import {
  DEFAULT_CAMERA,
  homeMapView,
} from "@/components/landing/landing-map-shared";
import type { LocalArea } from "@/lib/local-area";
import { validMapQuery } from "@/lib/map-query";

const urgut: LocalArea = {
  region: "Samarqand",
  district: "Urgut",
  lat: 39.42121,
  lng: 67.24344,
};

describe("homeMapView", () => {
  it("opens on Tashkent for a stranger and never claims to know where they are", () => {
    const view = homeMapView(null, null);
    expect(view.camera).toEqual(DEFAULT_CAMERA);
    expect(view.you).toBeNull();
  });

  it("opens around the seeker's area, with a dot only for a device position", () => {
    const picked = homeMapView(null, {
      region: "Buxoro",
      district: null,
      lat: null,
      lng: null,
    });
    expect(picked.camera.to.lat).toBeCloseTo(39.77, 1);
    expect(picked.you).toBeNull();
    const located = homeMapView(null, urgut);
    expect(located.camera.to).toEqual({ lat: urgut.lat, lng: urgut.lng });
    expect(located.you).toEqual({ lat: urgut.lat, lng: urgut.lng });
  });

  it("puts home first and asks the server only about a coarse square around it", () => {
    const home = { lat: 41.31234, lng: 69.27654 };
    const view = homeMapView(home, urgut);
    expect(view.camera).toEqual({ to: home, zoom: 13 });
    expect(view.you).toBeNull();
    const near = homeMapView({ lat: 41.3118, lng: 69.2759 }, null);
    expect(near.bounds).toEqual(view.bounds);
    for (const bounds of [view.bounds, view.wider])
      expect(validMapQuery({ bounds })).toBe(true);
    expect(view.wider[0]).toBeLessThan(view.bounds[0]);
  });
});

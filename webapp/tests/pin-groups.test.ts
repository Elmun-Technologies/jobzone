import { describe, expect, it } from "vitest";

import { foldOverlaps } from "@/components/map/pin-groups";

const job = (id: string, lat: number, lng: number, salaryMax: number) => ({
  id,
  lat,
  lng,
  salaryMax,
});

describe("foldOverlaps", () => {
  // 1 degree = 1000 px: easy to reason about.
  const project = (lat: number, lng: number) => ({
    x: lng * 1000,
    y: -lat * 1000,
  });

  it("folds pills that would overlap on screen, led by the best pay", () => {
    const g = foldOverlaps(
      [job("a", 0, 0, 3), job("b", 0.01, 0.05, 8), job("c", 0, 0.2, 5)],
      project,
    );
    expect(g.map((x) => [x.lead.id, x.also])).toEqual([
      ["b", ["a"]],
      ["c", []],
    ]);
  });

  it("always folds one address", () => {
    const g = foldOverlaps([job("a", 1, 1, 9), job("b", 1, 1, 2)], project);
    expect(g).toEqual([
      { lead: expect.objectContaining({ id: "a" }), also: ["b"] },
    ]);
  });

  it("keeps pills apart once they have room", () => {
    const g = foldOverlaps([job("a", 0, 0, 3), job("b", 0, 0.1, 8)], project);
    expect(g).toHaveLength(2);
  });
});

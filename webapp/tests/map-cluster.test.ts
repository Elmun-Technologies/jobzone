import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { boundsOf, gridCluster } from "@/components/map/cluster";
import {
  LIST_PAGE,
  mapHeading,
  visibleCards,
} from "@/components/map/map-heading";
import {
  clusterMarkup,
  clusterRadius,
  clusterSize,
  dotPinMarkup,
  salaryPinMarkup,
} from "@/components/map/pin-markup";

import en from "../messages/en.json";
import ru from "../messages/ru.json";
import uz from "../messages/uz.json";

// 1 degree = 1000 px, y grows southwards like screen space.
const project = (lat: number, lng: number) => ({
  x: lng * 1000,
  y: -lat * 1000,
});
const pt = (id: string, lat: number, lng: number) => ({ id, lat, lng });

describe("gridCluster", () => {
  it("folds a dense spot into one cluster at its members' mean", () => {
    // Imported vacancies at one town centre with a small jitter.
    const heap = Array.from({ length: 30 }, (_, i) =>
      pt(`t${i}`, 41.3 + (i % 5) * 0.004, 69.28 + Math.floor(i / 5) * 0.004),
    );
    const { clusters, singles } = gridCluster(heap, project, 64);
    expect(singles).toEqual([]);
    const total = clusters.reduce((n, c) => n + c.members.length, 0);
    expect(total).toBe(30);
    // A 20 px wide heap never splits into touching bubbles.
    expect(clusters).toHaveLength(1);
    expect(clusters[0].lat).toBeCloseTo(41.308, 3);
    expect(clusters[0].lng).toBeCloseTo(69.29, 3);
  });

  it("merges a heap that straddles a cell border", () => {
    // x = 63 and 65 px sit in different 64 px cells.
    const { clusters, singles } = gridCluster(
      [pt("a", 0, 0.063), pt("b", 0, 0.065), pt("c", 0, 0.0655)],
      project,
      64,
    );
    expect(singles).toEqual([]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].members.map((m) => m.id).sort()).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("keeps a lone pin a pin and far-apart groups apart", () => {
    const { clusters, singles } = gridCluster(
      [
        pt("lone", 0, 1),
        pt("a1", 0, 0.001),
        pt("a2", 0, 0.002),
        pt("b1", 0.5, 0.5),
        pt("b2", 0.5, 0.501),
      ],
      project,
      64,
    );
    expect(singles.map((s) => s.id)).toEqual(["lone"]);
    expect(clusters).toHaveLength(2);
    expect(clusters.map((c) => c.members.length)).toEqual([2, 2]);
  });

  it("returns nothing for nothing", () => {
    expect(gridCluster([], project)).toEqual({ clusters: [], singles: [] });
  });
});

describe("boundsOf", () => {
  it("frames the members", () => {
    expect(boundsOf([pt("a", 1, 2), pt("b", 3, 1), pt("c", 2, 5)])).toEqual([
      [1, 1],
      [3, 5],
    ]);
  });

  it("is null for one address (zoom in instead of fitting a point)", () => {
    expect(boundsOf([pt("a", 41.3, 69.2), pt("b", 41.3, 69.2)])).toBeNull();
    expect(boundsOf([])).toBeNull();
  });
});

describe("map pins", () => {
  it("draws a salary as a volt bubble and no salary as a dot", () => {
    const bubble = salaryPinMarkup({ pill: "6 mln", jobId: "j1", cls: "" });
    expect(bubble).toContain('class="ypin "');
    expect(bubble).toContain("6 mln");
    const dot = dotPinMarkup({ jobId: "j2", cls: "", also: ["j3"] });
    expect(dot).toContain('data-job-id="j2"');
    expect(dot).toContain('data-also="j3"');
    expect(dot).toContain("ypin-dot");
    // No text on the dot: "Kelishiladi" never lands on the map.
    expect(dot).not.toMatch(/>[^<]+</);
  });

  it("sizes clusters by count", () => {
    expect([1, 9, 10, 99, 100, 999, 1000, 5000].map(clusterSize)).toEqual([
      "s",
      "s",
      "m",
      "m",
      "l",
      "l",
      "xl",
      "xl",
    ]);
    expect(clusterRadius("s")).toBeLessThan(clusterRadius("xl"));
    expect(clusterMarkup({ count: 42, size: "m" })).toBe(
      '<div class="ycluster ycluster--m">42</div>',
    );
  });
});

describe("mapHeading", () => {
  it("shows the true total and how many are on the map", () => {
    expect(
      mapHeading({ total: 2140, onMap: 2000, shown: 2000, filtered: false }),
    ).toEqual({ count: 2140, onMap: 2000, among: null });
  });

  it("says nothing extra when the map holds every vacancy", () => {
    expect(
      mapHeading({ total: 812, onMap: 812, shown: 812, filtered: false }),
    ).toEqual({ count: 812, onMap: null, among: null });
  });

  it("counts filter matches among the ones on the map", () => {
    expect(
      mapHeading({ total: 2140, onMap: 2000, shown: 37, filtered: true }),
    ).toEqual({ count: 37, onMap: null, among: 2000 });
    expect(
      mapHeading({ total: 500, onMap: 500, shown: 37, filtered: true }),
    ).toEqual({ count: 37, onMap: null, among: null });
  });
});

describe("visibleCards", () => {
  const jobs = Array.from({ length: 120 }, (_, i) => ({ id: `j${i}` }));

  it("renders one page", () => {
    expect(visibleCards(jobs, LIST_PAGE, null)).toHaveLength(LIST_PAGE);
  });

  it("adds a picked card that sits past the page", () => {
    const cards = visibleCards(jobs, LIST_PAGE, "j99");
    expect(cards).toHaveLength(LIST_PAGE + 1);
    expect(cards.at(-1)?.id).toBe("j99");
    expect(visibleCards(jobs, LIST_PAGE, "j3")).toHaveLength(LIST_PAGE);
  });
});

describe("map heading copy", () => {
  it("reads naturally in every language", () => {
    const uzT = createTranslator({ locale: "uz", messages: uz });
    const ruT = createTranslator({ locale: "ru", messages: ru });
    const enT = createTranslator({ locale: "en", messages: en });
    expect(uzT("explore.map.total", { count: "2 140", num: 2140 })).toBe(
      "2 140 ta vakansiya",
    );
    expect(uzT("explore.map.onMap", { count: "2 000" })).toBe(
      "2 000 tasi xaritada",
    );
    expect(ruT("explore.map.total", { count: "2 141", num: 2141 })).toBe(
      "2 141 вакансия",
    );
    expect(ruT("explore.map.cluster", { count: "25", num: 25 })).toBe(
      "25 вакансий — приблизить",
    );
    expect(enT("explore.map.total", { count: "1", num: 1 })).toBe("1 job");
  });
});

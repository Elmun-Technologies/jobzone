import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// The /explore map's own logic end to end on the Leaflet (OSM) engine:
// clustering, the true-total heading, the paged list and the list toggle.

vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${JSON.stringify(values)}` : key,
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: Record<string, unknown>) => (
    <a href={String(href)} {...(rest as object)}>
      {children as React.ReactNode}
    </a>
  ),
}));
vi.mock("@/lib/home-point", () => ({
  useHomePoint: () => ({ point: null, set: vi.fn() }),
}));
vi.mock("@/components/commute/home-point-button", () => ({
  HomePointButton: () => null,
}));
vi.mock("@/components/commute/commute-badge", () => ({
  CommuteBadge: () => null,
}));
vi.mock("@/components/jobs/quick-apply-button", () => ({
  QuickApplyButton: () => null,
}));

import JobsMapInner from "@/components/map/jobs-map-inner";

import { makeJob } from "./fixtures";

beforeAll(() => {
  // Leaflet sizes the map from the container; jsdom lays nothing out.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 1280,
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: () => 800,
  });
  window.matchMedia = ((q: string) => ({
    matches: q.includes("1280") || q.includes("1024"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

// 120 vacancies piled around central Tashkent (an import's town-centre
// jitter) plus one far away in Samarqand.
const jobs = [
  ...Array.from({ length: 120 }, (_, i) =>
    makeJob({
      id: `t${i}`,
      title: `Ish ${i}`,
      lat: 41.3111 + (i % 10) * 0.002,
      lng: 69.2797 + Math.floor(i / 10) * 0.002,
      salaryMin: i % 3 === 0 ? null : 5_000_000,
      salaryMax: null,
    }),
  ),
  makeJob({ id: "sam", lat: 39.65, lng: 66.96, salaryMax: 7_000_000 }),
];

describe("explore map", () => {
  it("clusters the heap, says the true total and pages the list", async () => {
    await act(async () => {
      render(<JobsMapInner jobs={jobs} total={2140} />);
    });
    // One ink cluster holds the central heap instead of 120 overlapping pins.
    const clusters = document.querySelectorAll(".ycluster");
    expect(clusters.length).toBeGreaterThan(0);
    const counted = [...clusters].reduce(
      (n, c) => n + Number(c.textContent),
      0,
    );
    expect(counted).toBe(120);

    // The heading counts every open vacancy and how many the map holds.
    expect(
      screen.getByText(
        `map.total:${JSON.stringify({ count: "2 140", num: 2140 })}`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`map.onMap:${JSON.stringify({ count: "121" })}`),
    ).toBeInTheDocument();

    // The list renders a page, then more on request.
    const list = document.getElementById("explore-list")!;
    expect(list.querySelectorAll("[data-row-id]")).toHaveLength(50);
    fireEvent.click(screen.getByText("map.showMore"));
    expect(list.querySelectorAll("[data-row-id]")).toHaveLength(100);

    // The panel toggle reports its state and closes the panel.
    const toggle = screen.getByRole("button", { name: "map.closeList" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle);
    expect(document.getElementById("explore-list")).toBeNull();
    expect(
      screen.getByRole("button", { name: "map.openList" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("counts filter matches among the ones on the map", async () => {
    await act(async () => {
      render(<JobsMapInner jobs={jobs} total={2140} />);
    });
    fireEvent.change(screen.getAllByRole("searchbox")[0], {
      target: { value: "Ish 11" },
    });
    // "Ish 11", "Ish 110".."Ish 119"
    expect(
      screen.getByText(`map.total:${JSON.stringify({ count: "11", num: 11 })}`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`map.amongOnMap:${JSON.stringify({ count: "121" })}`),
    ).toBeInTheDocument();
  });
});

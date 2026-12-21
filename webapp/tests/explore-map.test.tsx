import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import L from "leaflet";
import { useEffect } from "react";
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
const state = vi.hoisted(() => ({
  area: null as LocalArea | null,
  home: null as LatLng | null,
  yandex: false,
  load: vi.fn(),
  camera: { panTo: vi.fn(), zoomBy: vi.fn(), fitBounds: vi.fn() },
}));
vi.mock("@/lib/actions/jobs", () => ({ loadMoreMapJobs: state.load }));
vi.mock("@/lib/use-local-area", () => ({
  useLocalArea: () => ({ area: state.area }),
}));
vi.mock("@/components/site-config/site-config-provider", () => ({
  useSiteConfig: () => ({ yandexMapsKey: state.yandex ? "test" : "" }),
}));
vi.mock("@/components/map/yandex-map", () => ({
  YandexMap: ({
    initial,
    jobs,
    onApi,
  }: {
    initial: Camera | null;
    jobs: unknown[];
    onApi: (api: MapApi) => void;
  }) => {
    useEffect(() => onApi(state.camera), [onApi]);
    return (
      <div data-testid="yandex" data-count={jobs.length}>
        {JSON.stringify(initial)}
      </div>
    );
  },
}));
vi.mock("@/lib/home-point", () => ({
  useHomePoint: () => ({ point: state.home, set: vi.fn() }),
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

import type { Camera } from "@/components/map/explore-camera";
import type { MapApi } from "@/components/map/map-api";
import type { LatLng } from "@/lib/geo";
import type { LocalArea } from "@/lib/local-area";
import { cityLatLng } from "@/lib/uz-geo";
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

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  state.home = null;
  state.area = null;
  state.yandex = false;
  state.load.mockReset();
  state.camera.panTo.mockClear();
  vi.restoreAllMocks();
});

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

describe("Explore camera", () => {
  const sample = [jobs[0], jobs.at(-1)!];
  const map = () => <JobsMapInner jobs={sample} total={2} fullBleed />;
  const samarqand = {
    region: "Samarqand",
    district: null,
    lat: 39.65,
    lng: 66.96,
  };

  it("opens Leaflet on the rounded area before home without filtering the list", () => {
    state.area = samarqand;
    state.home = cityLatLng("Toshkent");
    const setView = vi.spyOn(L.Map.prototype, "setView");
    render(map());
    expect(setView).toHaveBeenCalledWith([39.65, 66.96], 13);
    expect(
      document.querySelectorAll("#explore-list [data-row-id]"),
    ).toHaveLength(2);
  });

  it("opens Yandex on the selected district without filtering pins", () => {
    state.yandex = true;
    state.area = { region: "Xorazm", district: "Xiva", lat: null, lng: null };
    render(map());
    expect(screen.getByTestId("yandex")).toHaveTextContent(
      JSON.stringify({ to: cityLatLng("Xiva"), zoom: 11 }),
    );
    expect(screen.getByTestId("yandex")).toHaveAttribute("data-count", "2");
    expect(state.camera.panTo).not.toHaveBeenCalled();
  });

  it("applies a delayed area once, then keeps the user's pan or zoom", () => {
    state.yandex = true;
    const { rerender } = render(map());
    state.area = samarqand;
    rerender(map());
    rerender(map());
    expect(state.camera.panTo).toHaveBeenCalledWith(
      { lat: 39.65, lng: 66.96 },
      13,
    );
    fireEvent.pointerDown(screen.getByTestId("yandex"));
    state.area = { ...samarqand, lat: 39.66 };
    rerender(map());
    expect(state.camera.panTo).toHaveBeenCalledTimes(1);
  });

  it("leaves Leaflet alone after wheel zoom even when home and area arrive late", () => {
    const { rerender, container } = render(map());
    const flyTo = vi.spyOn(L.Map.prototype, "flyTo");
    const panTo = vi.spyOn(L.Map.prototype, "panTo");
    fireEvent.wheel(container.querySelector(".leaflet-container")!);
    state.home = cityLatLng("Buxoro");
    state.area = samarqand;
    rerender(map());
    expect(flyTo).not.toHaveBeenCalled();
    expect(panTo).not.toHaveBeenCalled();
  });

  it.each([
    ["?lat=41.4&lng=69.2&zoom=15", { to: { lat: 41.4, lng: 69.2 }, zoom: 15 }],
    ["?city=Andijan", { to: cityLatLng("Andijon"), zoom: 11 }],
    ["?minSalary=4000000", { to: cityLatLng("Buxoro"), zoom: 13 }],
    ["#near", { to: cityLatLng("Buxoro"), zoom: 13 }],
  ])("respects an explicit link %s", (url, expected) => {
    state.yandex = true;
    window.history.replaceState(null, "", "/explore" + url);
    state.home = cityLatLng("Buxoro");
    state.area = samarqand;
    render(map());
    expect(screen.getByTestId("yandex")).toHaveTextContent(
      JSON.stringify(expected),
    );
  });
});

describe("progressive map loading", () => {
  it("finds a match after 2,000 even from an empty filter, without moving Yandex", async () => {
    state.yandex = true;
    const batch = Array.from({ length: 2000 }, (_, i) =>
      makeJob({ id: String(i), title: "Kassir" }),
    );
    state.load.mockResolvedValueOnce({
      jobs: [batch[1999], makeJob({ id: "last", title: "Muhandis" })],
      total: 2002,
      nextOffset: null,
    });
    render(<JobsMapInner jobs={batch} total={2002} fullBleed />);
    expect(state.load).not.toHaveBeenCalled();
    const engine = screen.getByTestId("yandex");
    fireEvent.change(screen.getAllByRole("searchbox")[0], {
      target: { value: "Muhandis" },
    });
    expect(engine).toHaveAttribute("data-count", "0");
    expect(screen.getAllByText("map.emptyPartial")).toHaveLength(2);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /map.loadPins/ }));
    });
    expect(state.load).toHaveBeenCalledWith(2000);
    expect(engine).toHaveAttribute("data-count", "1");
    expect(screen.queryByRole("button", { name: /map.loadPins/ })).toBeNull();
    expect(state.camera.panTo).not.toHaveBeenCalled();
    fireEvent.change(screen.getAllByRole("searchbox")[0], {
      target: { value: "" },
    });
    expect(engine).toHaveAttribute("data-count", "2001");
  });

  it("retries the same page on Leaflet, keeps the viewport and advances past duplicate rows", async () => {
    state.load
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        jobs: [jobs[0], jobs[1]],
        total: 4,
        nextOffset: 3,
      })
      .mockResolvedValueOnce({ jobs: [jobs[2]], total: 4, nextOffset: null });
    const { container } = render(
      <JobsMapInner jobs={[jobs[0]]} total={4} fullBleed />,
    );
    const map = container.querySelector(".leaflet-container");
    const panTo = vi.spyOn(L.Map.prototype, "panTo");
    const flyTo = vi.spyOn(L.Map.prototype, "flyTo");
    for (const name of [/map.loadPins/, /map.retryPins/, /map.loadPins/]) {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name }));
      });
    }
    expect(state.load.mock.calls).toEqual([[1], [1], [3]]);
    expect(
      document.querySelectorAll("#explore-list [data-row-id]"),
    ).toHaveLength(3);
    expect(container.querySelector(".leaflet-container")).toBe(map);
    expect(flyTo).not.toHaveBeenCalled();
    expect(panTo).not.toHaveBeenCalled();
  });
});

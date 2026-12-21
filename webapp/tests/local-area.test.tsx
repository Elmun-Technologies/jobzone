import { readFileSync } from "node:fs";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { areaAt, type Boundaries } from "@/lib/area-boundaries";
import { areaFromName, areaValue, localityTier } from "@/lib/local-area";
import {
  AREA_COOKIE,
  parseSelection,
  selectionCookie,
} from "@/lib/local-area-cookie";
import { LocalAreaProvider, useLocalArea } from "@/lib/use-local-area";
import { UZ_REGION_NAMES, districtsFor } from "@/lib/uz-districts";
import { placeAliases } from "@/lib/place-aliases";

const data = JSON.parse(
  readFileSync("public/geo/uz-v1.json", "utf8"),
) as Boundaries;
const router = { refresh: vi.fn() };
let city: string | null = null;
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => ({ city }),
}));
const bukhara = areaValue("Buxoro", "Buxoro", 39.77, 64.42)!;
const raw = {
  coords: { latitude: 39.773245, longitude: 64.421033, accuracy: 50 },
} as GeolocationPosition;
it("covers the 14 regions with valid district names and checks borders rather than nearest cities", () => {
  const regions = new Set<string>();
  for (const [r, d] of data.polygons) {
    regions.add(r);
    expect(districtsFor(r)).toContain(d);
  }
  expect(regions).toEqual(new Set(UZ_REGION_NAMES));
  expect(areaAt(data, 39.773245, 64.421033)).toEqual(bukhara);
  expect(areaAt(data, 41.31108, 69.2797)?.region).toBe("Toshkent shahri");
  expect(areaAt(data, 41.468, 69.586)?.region).toBe("Toshkent viloyati");
  expect(areaAt(data, 39.6542, 66.9597)?.region).toBe("Samarqand");
  expect(areaAt(data, 42.9, 69.6)).toBeNull();
  expect(areaAt(data, NaN, 69.6)).toBeNull();
});
it("keeps mobile and browser aliases aligned for imported city-only jobs", () => {
  const dart = readFileSync(
    "../lib/features/geo/domain/place_aliases.dart",
    "utf8",
  );
  for (const [alias, value] of placeAliases)
    expect(dart).toContain("'" + alias + "': '" + value + "'");
  expect(areaFromName("г. Ташкент")?.region).toBe("Toshkent shahri");
  expect(areaFromName("Ташкентская область")?.region).toBe("Toshkent viloyati");
  expect(areaFromName("Чиланзарский район")?.district).toBe("Chilonzor");
  expect(areaFromName("O‘zbekiston")).toBeNull();
  expect(
    localityTier({ city: "Бухара", lat: 39.78, lng: 64.42 }, bukhara),
  ).toBe(0);
  expect(localityTier({ city: "Bukhara" }, bukhara)).toBe(1);
  expect(localityTier({ city: "Kogon", lat: 39.72, lng: 64.55 }, bukhara)).toBe(
    2,
  );
  expect(localityTier({ city: "Gʻijduvon" }, bukhara)).toBe(3);
  expect(localityTier({ city: "Toshkent" }, bukhara)).toBe(4);
});
it("rejects stale fixes, impossible district pairs, malformed data and raw coordinates", () => {
  const encode = (v: unknown) => encodeURIComponent(JSON.stringify(v));
  expect(
    parseSelection(encode(["auto", "Buxoro", "Buxoro", 39, 64, Date.now() - 1]))
      .area,
  ).toBeNull();
  expect(
    parseSelection(encode(["manual", "Buxoro", "Sergeli"])).area,
  ).toBeNull();
  expect(parseSelection("%%%").area).toBeNull();
  const encoded = selectionCookie({
    mode: "auto",
    area: { ...bukhara, lat: 39.773245, lng: 64.421033 },
  });
  expect(encoded).not.toMatch(/39.773245|64.421033/);
  expect(parseSelection(encoded.split(";")[0].split("=")[1]).area).toEqual(
    bukhara,
  );
});
function TestArea() {
  const state = useLocalArea();
  return (
    <>
      <span>{state.area?.region ?? state.mode}</span>
      <button onClick={() => state.choose(areaValue("Samarqand"))}>
        select
      </button>
      <button onClick={() => state.choose(null)}>all</button>
      <button onClick={() => void state.detect()}>device</button>
      <output>{state.status}</output>
    </>
  );
}
function mount() {
  return render(
    <LocalAreaProvider>
      <TestArea />
    </LocalAreaProvider>,
  );
}
describe("device permission and area preferences", () => {
  const getCurrentPosition = vi.fn();
  const permission = Object.assign(new EventTarget(), { state: "prompt" });
  const request = vi.fn();
  beforeEach(() => {
    city = null;
    permission.state = "prompt";
    router.refresh.mockClear();
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition },
      permissions: { query: async () => permission },
    });
    getCurrentPosition.mockReset();
    vi.stubGlobal(
      "fetch",
      request
        .mockReset()
        .mockResolvedValue({ ok: true, json: async () => data }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.cookie = AREA_COOKIE + "=; Path=/; Max-Age=0";
  });
  it("does not prompt on first visit, offers the profile city and remembers nationwide", async () => {
    city = "Bukhara";
    const page = mount();
    await act(async () => {});
    expect(screen.getByText("Buxoro")).toBeVisible();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("all"));
    page.unmount();
    permission.state = "granted";
    mount();
    await waitFor(() => expect(screen.queryByText("Buxoro")).toBeNull());
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
  it("automatically locates on grant, uses only the static file, and removes a revoked fix", async () => {
    permission.state = "granted";
    getCurrentPosition.mockImplementation((ok) => ok(raw));
    mount();
    await screen.findByText("Buxoro");
    expect(request).toHaveBeenCalledWith(
      "/geo/uz-v1.json",
      expect.objectContaining({ credentials: "omit" }),
    );
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(document.cookie).not.toMatch(/39.773245|64.421033/);
    act(() => {
      permission.state = "denied";
      permission.dispatchEvent(new Event("change"));
    });
    expect(screen.getByText("auto")).toBeVisible();
    expect(document.cookie).not.toContain(AREA_COOKIE);
  });
  it("ignores a late fix after manual selection, preserving it if a later prompt fails", async () => {
    mount();
    await act(async () => {});
    fireEvent.click(screen.getByText("device"));
    const callback = getCurrentPosition.mock.calls[0][0];
    fireEvent.click(screen.getByText("select"));
    await act(async () => callback(raw));
    expect(screen.getByText("Samarqand")).toBeVisible();
    getCurrentPosition.mockImplementation((_ok, fail) => fail({ code: 1 }));
    fireEvent.click(screen.getByText("device"));
    await screen.findByText("denied");
    expect(screen.getByText("Samarqand")).toBeVisible();
  });
});

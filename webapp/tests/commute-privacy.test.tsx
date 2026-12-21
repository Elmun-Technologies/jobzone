import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommuteStrip } from "@/components/commute/commute-strip";
import { useHomePoint } from "@/lib/home-point";
import en from "../messages/en.json";

const state = vi.hoisted(() => ({
  session: { signedIn: true as boolean | null, userId: null as string | null },
  load: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => state.session,
}));
vi.mock("@/lib/actions/home-point", () => ({
  loadHomePoint: state.load,
  saveHomePoint: state.save,
}));
vi.mock("@/components/commute/home-point-button", () => ({
  HomePointButton: () => <span>Set home</span>,
}));

const exact = { lat: 41.31497, lng: 69.27613 };
beforeEach(() => {
  state.load.mockReset().mockResolvedValue(null);
  state.save.mockReset().mockResolvedValue({ ok: true });
  state.session = { signedIn: true, userId: "a" };
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});
describe("commute privacy", () => {
  it("discloses external sharing and opens a rounded route only on activation", () => {
    localStorage.setItem("yolla.homePoint", "a|41.31497,69.27613");
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CommuteStrip lat={41.31567} lng={69.28531} />
      </NextIntlClientProvider>,
    );
    const route = screen.getByRole("button", { name: en.commute.routeCta });
    expect(route).toHaveAccessibleDescription(en.commute.routeHint);
    expect(screen.getByText(en.commute.routeHint)).toBeVisible();
    expect(document.querySelector('[href*="yandex"]')).toBeNull();
    fireEvent.mouseOver(route);
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(route);
    expect(open).toHaveBeenCalledExactlyOnceWith(
      "https://yandex.uz/maps/?rtext=41.31,69.28~41.31567,69.28531&rtt=mt",
      "_blank",
      "noopener,noreferrer",
    );
  });
  it("sends only the coarse pin to the profile, keeps local precision and hides it across accounts", async () => {
    state.session.userId = "b";
    localStorage.setItem("yolla.homePoint", "41.31497,69.27613");
    const { result, rerender } = renderHook(useHomePoint);
    expect(result.current.point).toBeNull();
    await act(async () => {
      await result.current.set(exact);
    });
    expect(state.save).toHaveBeenCalledExactlyOnceWith(
      { lat: 41.315, lng: 69.275 },
      "b",
    );
    expect(result.current.point).toEqual(exact);
    const previousSet = result.current.set;
    state.session.userId = "c";
    rerender();
    expect(result.current.point).toBeNull();
    expect(localStorage.getItem("yolla.homePoint")).toBeNull();
    await act(async () => {
      await previousSet(exact);
    });
    expect(state.save).toHaveBeenCalledTimes(1);
    expect(result.current.point).toBeNull();
  });
  it("drops a late account response after switching to a guest", async () => {
    state.session.userId = "old";
    const request = Promise.withResolvers<typeof exact>();
    state.load.mockReturnValue(request.promise);
    const { result, rerender } = renderHook(useHomePoint);
    expect(state.load).toHaveBeenCalledExactlyOnceWith("old");
    state.session = { signedIn: false, userId: null };
    rerender();
    await act(async () => request.resolve(exact));
    expect(result.current.point).toBeNull();
    await act(async () => {
      await result.current.set(exact);
    });
    expect(result.current.point).toEqual(exact);
    expect(state.save).not.toHaveBeenCalled();
  });
});

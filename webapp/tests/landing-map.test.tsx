import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LandingMap } from "@/components/landing/landing-map";

vi.mock("next/dynamic", () => ({
  default: () => () => <div data-testid="map" />,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("landing map", () => {
  it("defers the map until the placeholder approaches the viewport, then detaches the observer", () => {
    let update: (entries: { isIntersecting: boolean }[]) => void;
    const disconnect = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof update) {
          update = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    render(<LandingMap />);
    expect(screen.queryByTestId("map")).toBeNull();
    act(() => update([{ isIntersecting: false }]));
    expect(screen.queryByTestId("map")).toBeNull();
    act(() => update([{ isIntersecting: true }]));
    expect(screen.getByTestId("map")).toBeVisible();
    expect(disconnect).toHaveBeenCalledOnce();
  });
  it("keeps the map available when observation is unavailable", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<LandingMap />);
    expect(screen.getByTestId("map")).toBeVisible();
  });
});

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { PlanReturn } from "@/components/tariffs/plan-return";
const analytics = vi.hoisted(() => ({
  allowed: true,
  track: vi.fn(),
  check: () => {},
}));
vi.mock("@/lib/analytics/track", () => ({ track: analytics.track }));
vi.mock("@/lib/consent", () => ({
  analyticsAllowed: () => analytics.allowed,
  subscribeConsent: (fn: () => void) => {
    analytics.check = fn;
    return () => {};
  },
}));
vi.mock("next-intl", () => ({ useLocale: () => "uz" }));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  analytics.allowed = true;
  analytics.track.mockReset();
});
it("counts a visible calculator and its first open once, even in strict mode", () => {
  vi.stubEnv("NEXT_PUBLIC_YOLLA_ROI_EXPERIMENT", "1");
  vi.spyOn(Math, "random").mockReturnValue(0.1);
  let visible = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: (v: unknown[]) => void) {
        visible = () => cb([{ isIntersecting: true, intersectionRatio: 1 }]);
      }
      observe() {}
      disconnect() {}
    },
  );
  const { container } = render(
    <StrictMode>
      <PlanReturn
        options={[
          { code: "a", name: "Premium", price: 25000, durationDays: 30 },
        ]}
      />
    </StrictMode>,
  );
  expect(analytics.track).not.toHaveBeenCalled();
  visible();
  visible();
  const details = container.querySelector("details")!;
  details.open = true;
  fireEvent(details, new Event("toggle"));
  fireEvent(details, new Event("toggle"));
  expect(analytics.track.mock.calls).toEqual([
    ["roi_impression", { variant: "a" }],
    ["roi_open", { variant: "a" }],
  ]);
  analytics.allowed = false;
  act(() => analytics.check());
  fireEvent(details, new Event("toggle"));
  expect(analytics.track).toHaveBeenCalledTimes(2);
});

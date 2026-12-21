import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { CountUp } from "@/components/ui/count-up";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("starts on the first painted frame even if its timestamp predates the observer callback", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.spyOn(performance, "now").mockReturnValue(100);
  let frame: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frame = cb;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        private callback: (entries: { isIntersecting: boolean }[]) => void,
      ) {}
      observe() {
        this.callback([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );

  const { container } = render(<CountUp value={24} durationMs={1000} />);
  act(() => frame(84));
  expect(container.textContent).toBe("0");
  act(() => frame(584));
  expect(container.textContent).toBe("21");
  act(() => frame(1084));
  expect(container.textContent).toBe("24");
});

it("shows the current total without animation when motion is reduced", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const { container, rerender } = render(<CountUp value={24} />);
  expect(container.textContent).toBe("24");
  rerender(<CountUp value={0} />);
  expect(container.textContent).toBe("0");
});

it("keeps the real figure for instant updates and browsers without observation", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const observe = vi.fn();
  vi.stubGlobal("IntersectionObserver", observe);
  const { container, rerender } = render(<CountUp value={24} durationMs={0} />);
  expect(container.textContent).toBe("24");
  expect(observe).not.toHaveBeenCalled();
  vi.stubGlobal("IntersectionObserver", undefined);
  rerender(<CountUp value={13} />);
  expect(container.textContent).toBe("13");
});

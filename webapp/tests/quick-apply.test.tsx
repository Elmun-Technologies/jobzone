import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  quickApply: vi.fn(),
  push: vi.fn(),
  playSuccess: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/actions/apply", () => ({ quickApply: mocks.quickApply }));
vi.mock("@/lib/analytics/track", () => ({ track: vi.fn() }));
vi.mock("@/lib/sound", () => ({ playSuccess: mocks.playSuccess }));
import { QuickApplyButton } from "@/components/jobs/quick-apply-button";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("quick apply", () => {
  it("shows network errors without silently navigating away", async () => {
    mocks.quickApply.mockRejectedValue(new Error("offline"));
    render(<QuickApplyButton jobId="job" />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByRole("alert")).toHaveTextContent("errUnknown");
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("shows duplicate as already applied, not a new submission", async () => {
    mocks.quickApply.mockResolvedValue({ duplicate: true });
    render(<QuickApplyButton jobId="job" />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(screen.getByText("alreadyApplied")).toBeInTheDocument(),
    );
    expect(mocks.playSuccess).not.toHaveBeenCalled();
  });
  it("routes required forms without attempting a quick submission", () => {
    render(<QuickApplyButton jobId="job" needsForm />);
    fireEvent.click(screen.getByRole("button"));
    expect(mocks.push).toHaveBeenCalledWith("/uz/jobs/job/apply");
    expect(mocks.quickApply).not.toHaveBeenCalled();
  });
});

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
  track: vi.fn(),
  primeFeedback: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/actions/apply", () => ({ quickApply: mocks.quickApply }));
vi.mock("@/lib/analytics/track", () => ({ track: mocks.track }));
vi.mock("@/lib/sound", () => ({
  playSuccess: mocks.playSuccess,
  primeFeedback: mocks.primeFeedback,
}));
import { JobPinCard } from "@/components/map/job-pin-card";
import { makeJob } from "./fixtures";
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
    expect(mocks.playSuccess).not.toHaveBeenCalled();
    expect(mocks.track).toHaveBeenCalledTimes(1);
    expect(mocks.track).toHaveBeenCalledWith(
      "job_apply_click",
      expect.anything(),
    );
  });
  it("shows duplicate as already applied, not a new submission", async () => {
    mocks.quickApply.mockResolvedValue({ duplicate: true });
    render(<QuickApplyButton jobId="job" />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(screen.getByText("alreadyApplied")).toBeInTheDocument(),
    );
    expect(mocks.playSuccess).not.toHaveBeenCalled();
    expect(mocks.track).toHaveBeenCalledTimes(1);
    expect(mocks.track).toHaveBeenCalledWith(
      "job_apply_click",
      expect.anything(),
    );
    expect(screen.getByRole("status")).not.toHaveClass("success-pop");
  });
  it("celebrates and counts only a confirmed new submission once", async () => {
    mocks.quickApply.mockResolvedValue({ ok: true });
    const { unmount } = render(<QuickApplyButton jobId="job" />);
    fireEvent.click(screen.getByRole("button"));
    expect(mocks.primeFeedback).toHaveBeenCalledOnce();
    expect(await screen.findByRole("status")).toHaveClass("success-pop");
    unmount();
    render(<QuickApplyButton jobId="job" />);
    expect(mocks.playSuccess).toHaveBeenCalledOnce();
    expect(mocks.track).toHaveBeenCalledTimes(2);
    expect(mocks.track).toHaveBeenLastCalledWith("job_apply_submit", {
      job_id: "job",
      path: "quick",
    });
  });
  it("does not carry an application tick between map pins", async () => {
    const job = makeJob({ id: "a", title: "Driver", screeningQuestions: [], requireCoverLetter: false });
    mocks.quickApply.mockResolvedValue({ ok: true });
    const { rerender } = render(<JobPinCard job={job} />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByRole("status")).toHaveTextContent("quickApplied");
    rerender(
      <JobPinCard job={{ ...job, id: "b", requireCoverLetter: true }} />,
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button"));
    expect(mocks.quickApply).toHaveBeenCalledOnce();
    expect(mocks.push).toHaveBeenCalledWith("/uz/jobs/b/apply");
  });
  it("routes required forms without attempting a quick submission", () => {
    render(<QuickApplyButton jobId="job" needsForm />);
    fireEvent.click(screen.getByRole("button"));
    expect(mocks.push).toHaveBeenCalledWith("/uz/jobs/job/apply");
    expect(mocks.quickApply).not.toHaveBeenCalled();
  });
});

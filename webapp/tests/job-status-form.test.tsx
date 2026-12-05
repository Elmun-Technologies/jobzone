import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const updateJobStatus = vi.hoisted(() => vi.fn());
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/actions/employer", () => ({ updateJobStatus }));
import { JobStatusForm } from "@/components/employer/job-status-form";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("job status form", () => {
  it("shows an error if the server does not change the job", async () => {
    updateJobStatus.mockResolvedValue({ error: true });
    render(
      <JobStatusForm locale="uz" jobId="job-1" action="close" label="Close" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("error");
    const formData = updateJobStatus.mock.calls[0][1] as FormData;
    expect(formData.get("jobId")).toBe("job-1");
    expect(formData.get("action")).toBe("close");
  });
});

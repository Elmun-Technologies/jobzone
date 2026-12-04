import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const setApplicationStatus = vi.hoisted(() => vi.fn());
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/actions/application-status", () => ({ setApplicationStatus }));
import { StatusSelect } from "@/components/employer/status-select";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("application status selector", () => {
  it("reverts and reports a network failure", async () => {
    setApplicationStatus.mockRejectedValue(new Error("offline"));
    render(<StatusSelect applicationId="app" initial="submitted" />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "interview" } });
    await waitFor(() => expect(select).toHaveValue("submitted"));
    expect(screen.getByRole("alert")).toHaveTextContent("error");
  });
  it("retains an accepted status", async () => {
    setApplicationStatus.mockResolvedValue({ ok: true });
    render(<StatusSelect applicationId="app" initial="submitted" />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "interview" } });
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveValue("interview");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("shows withdrawn as a disabled state rather than a different status", () => {
    render(<StatusSelect applicationId="app" initial="withdrawn" />);
    expect(screen.getByRole("combobox")).toHaveValue("withdrawn");
    expect(screen.getByRole("combobox")).toBeDisabled();
  });
  it("locks the selector and explains a concurrent withdrawal", async () => {
    setApplicationStatus.mockResolvedValue({ ok: false, reason: "withdrawn" });
    render(<StatusSelect applicationId="app" initial="submitted" />);
    const select = screen.getByRole("combobox");
    fireEvent.change(select, { target: { value: "hired" } });
    await waitFor(() => expect(select).toHaveValue("withdrawn"));
    expect(select).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "statusWithdrawnConflict",
    );
  });
});

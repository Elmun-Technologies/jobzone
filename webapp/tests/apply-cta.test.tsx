import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  session: { signedIn: true, userId: "user-1" as string | null },
  maybeSingle: vi.fn(),
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => mocks.session,
}));
vi.mock("@/components/jobs/quick-apply-button", () => ({
  QuickApplyButton: ({ onApplied }: { onApplied: () => void }) => (
    <button onClick={onApplied}>Apply</button>
  ),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: mocks.maybeSingle };
    q.select.mockReturnValue(q);
    q.eq.mockReturnValue(q);
    return { from: () => q };
  },
}));
import { ApplyCta } from "@/components/jobs/apply-cta";
beforeEach(() => {
  mocks.session.signedIn = true;
  mocks.session.userId = "user-1";
  mocks.maybeSingle.mockReset();
});
afterEach(() => cleanup());
describe("application CTA", () => {
  it("shares one in-flight status check for all three CTAs and refreshes on the next visit", async () => {
    const page = (
      <>
        {[1, 2, 3].map((i) => (
          <ApplyCta key={i} jobId="shared" needsForm={false} />
        ))}
      </>
    );
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: { id: "a" } })
      .mockResolvedValueOnce({ data: null });
    const { unmount } = render(page);
    await waitFor(() => expect(screen.getAllByText("applied")).toHaveLength(3));
    expect(mocks.maybeSingle).toHaveBeenCalledTimes(1);
    unmount();
    render(page);
    await waitFor(() => expect(mocks.maybeSingle).toHaveBeenCalledTimes(2));
    const buttons = screen.getAllByRole("button", { name: "Apply" });
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[0]);
    expect(screen.getAllByText("applied")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Apply" })).toBe(buttons[0]);
  });
  it("does not carry an applied state to a different user or vacancy", async () => {
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: { id: "app" } })
      .mockResolvedValue({ data: null });
    const { rerender } = render(<ApplyCta jobId="job-1" needsForm={false} />);
    await screen.findByText("applied");
    rerender(<ApplyCta jobId="job-2" needsForm={false} />);
    expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument();
    mocks.session.signedIn = false;
    mocks.session.userId = null;
    rerender(<ApplyCta jobId="job-1" needsForm={false} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument(),
    );
  });
});

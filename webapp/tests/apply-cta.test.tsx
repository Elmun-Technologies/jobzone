import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
  QuickApplyButton: () => <button>Apply</button>,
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

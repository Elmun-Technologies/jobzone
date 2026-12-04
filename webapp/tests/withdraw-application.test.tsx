import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  withdraw: vi.fn(),
  toast: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/lib/actions/application-status", () => ({
  withdrawApplication: mocks.withdraw,
}));
vi.mock("@/components/ui/toast", () => ({ toast: mocks.toast }));
import { WithdrawApplicationButton } from "@/components/account/withdraw-application-button";
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("withdraw application", () => {
  it("reports a rejected network request instead of leaving an unhandled error", async () => {
    mocks.withdraw.mockRejectedValue(new Error("offline"));
    render(<WithdrawApplicationButton applicationId="app" />);
    fireEvent.click(screen.getByRole("button", { name: "withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "withdrawYes" }));
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "withdrawFailed",
        variant: "error",
      }),
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
  it("reports a final status and refreshes instead of claiming withdrawal", async () => {
    mocks.withdraw.mockResolvedValue({ ok: false, reason: "final" });
    render(<WithdrawApplicationButton applicationId="app" />);
    fireEvent.click(screen.getByRole("button", { name: "withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "withdrawYes" }));
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "withdrawFinalStatus",
        variant: "error",
      }),
    );
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });
});

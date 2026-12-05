import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  insert: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: () => ({ insert: mocks.insert }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
import {
  setApplicationStatus,
  withdrawApplication,
} from "@/lib/actions/application-status";
beforeEach(() => {
  mocks.getUser.mockResolvedValue({ data: { user: { id: "user" } } });
});
afterEach(() => {
  vi.resetAllMocks();
});
describe("application status server actions", () => {
  it("reports final status without reporting success", async () => {
    mocks.rpc.mockResolvedValue({
      error: { code: "P0001", message: "application_withdrawal_final_status" },
    });
    await expect(withdrawApplication("app", "uz")).resolves.toEqual({
      ok: false,
      reason: "final",
    });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
  it("revalidates after a successful withdrawal", async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    await expect(withdrawApplication("app", "uz")).resolves.toEqual({
      ok: true,
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/uz/account/applications");
  });
  it("reports a concurrent withdrawal to the employer", async () => {
    mocks.insert.mockResolvedValue({
      error: { code: "P0001", message: "application_already_withdrawn" },
    });
    await expect(setApplicationStatus("app", "hired")).resolves.toEqual({
      ok: false,
      reason: "withdrawn",
    });
  });
  it("does not misclassify unrelated errors", async () => {
    mocks.insert.mockResolvedValue({
      error: { code: "42501", message: "application_already_withdrawn" },
    });
    await expect(setApplicationStatus("app", "hired")).resolves.toEqual({
      ok: false,
    });
  });
});

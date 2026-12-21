import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  rpc: vi.fn(),
  read: vi.fn(),
  configured: vi.fn(),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/admin/data/shared", () => ({ adminReadClient: mocks.read }));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: mocks.configured }));
vi.mock("@/lib/data/subscriptions", () => ({
  PLANS_TAG: "subscription-plans",
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: mocks.rpc }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  updateTag: mocks.updateTag,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string): never => {
    throw new Error(url);
  },
}));

import { PromoVisibility } from "@/components/admin/promo-visibility";
import { setPromoPublic } from "@/lib/actions/admin/subscriptions";
import { getAdminPromoCodes } from "@/lib/admin/data/subscriptions";
import { adminStrings } from "@/lib/admin/strings";
import type { AdminPromoRow } from "@/lib/admin/types";

const s = adminStrings.subscriptions;
const promo: AdminPromoRow = {
  code: "DEC20",
  percentOff: 20,
  audience: null,
  planCode: null,
  maxRedemptions: null,
  validUntil: "2026-12-21T12:00:00Z",
  isActive: true,
  isPublic: false,
  uses: 0,
  note: "Internal note",
};
const now = Date.parse("2026-12-21T11:59:59Z");

function form(target = "1", code = "dec20") {
  const data = new FormData();
  data.set("locale", "ru");
  data.set("code", code);
  data.set("public", target);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.configured.mockReturnValue(true);
  mocks.user.mockResolvedValue({ app_metadata: { role: "admin" } });
  mocks.rpc.mockResolvedValue({ error: null });
});
afterEach(cleanup);

describe("admin promo visibility", () => {
  it("reads the explicit flag rather than inferring publication from activation", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      not: vi.fn().mockReturnThis(),
      limit: vi
        .fn()
        .mockResolvedValueOnce({
          data: [
            { code: "PUBLIC", is_active: true, is_public: true },
            { code: "PRIVATE", is_active: true, is_public: false },
          ],
        })
        .mockResolvedValueOnce({ data: [] }),
    };
    mocks.read.mockResolvedValue({ from: () => query });
    expect(await getAdminPromoCodes()).toMatchObject([
      { code: "PUBLIC", isActive: true, isPublic: true },
      { code: "PRIVATE", isActive: true, isPublic: false },
    ]);
    expect(query.select).toHaveBeenCalledWith(
      expect.stringContaining("is_public"),
    );
    query.limit.mockResolvedValue({ error: { code: "42703" } });
    expect(await getAdminPromoCodes()).toBe("unavailable");
  });

  it("requires a second click that names the public exposure", () => {
    render(<PromoVisibility promo={promo} locale="uz" now={now} />);
    const publish = screen.getByRole("button", { name: s.promoPublish });
    expect(publish).toHaveAttribute("type", "button");
    fireEvent.click(publish);
    const confirm = screen.getByRole("button", { name: s.promoPublishConfirm });
    expect(confirm).toHaveAttribute("type", "submit");
    expect(new FormData(confirm.closest("form")!).get("public")).toBe("1");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    { isActive: false },
    { validUntil: null },
    { validUntil: "invalid" },
    { validUntil: new Date(now).toISOString() },
  ])("hides the publish control for an ineligible code %o", (row) => {
    render(
      <PromoVisibility promo={{ ...promo, ...row }} locale="uz" now={now} />,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("allows revocation after expiry without reactivating a code", () => {
    render(
      <PromoVisibility
        promo={{ ...promo, isPublic: true }}
        locale="uz"
        now={now + 1000}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: s.promoHide }));
    const confirm = screen.getByRole("button", { name: s.promoHideConfirm });
    expect(new FormData(confirm.closest("form")!).get("public")).toBe("0");
    expect(screen.getByText(s.promoExpired)).toBeInTheDocument();
  });

  it.each(["1", "0"])(
    "changes only visibility (%s) and refreshes pricing",
    async (target) => {
      await expect(setPromoPublic(form(target))).rejects.toThrow(
        "/ru/admin/subscriptions?notice=visibility#promokodlar",
      );
      expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(
        "admin_set_promo_public",
        {
          p_code: "DEC20",
          p_public: target === "1",
        },
      );
      expect(mocks.updateTag).toHaveBeenCalledWith("subscription-plans");
      expect(mocks.revalidatePath).toHaveBeenCalledWith(
        "/[locale]/tariflar",
        "page",
      );
      expect(mocks.revalidatePath).toHaveBeenCalledWith(
        "/[locale]/admin/subscriptions",
        "page",
      );
    },
  );

  it("rejects invalid input, signed-out callers, non-admins and offline requests", async () => {
    await expect(setPromoPublic(form("yes"))).rejects.toThrow(
      "notice=promoErr",
    );
    await expect(setPromoPublic(form("1", "x"))).rejects.toThrow(
      "notice=promoErr",
    );
    mocks.user.mockResolvedValue(null);
    await expect(setPromoPublic(form())).rejects.toThrow("notice=promoErr");
    mocks.user.mockResolvedValue({ user_metadata: { role: "admin" } });
    await expect(setPromoPublic(form())).rejects.toThrow("notice=promoErr");
    mocks.configured.mockReturnValue(false);
    await expect(setPromoPublic(form())).rejects.toThrow("notice=promoErr");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each(["promo_inactive", "promo_expiry_required"])(
    "reports %s after a stale click",
    async (message) => {
      mocks.rpc.mockResolvedValue({ error: { message } });
      await expect(setPromoPublic(form())).rejects.toThrow(
        "notice=promoIneligible",
      );
      expect(mocks.updateTag).not.toHaveBeenCalled();
    },
  );

  it("reports a failed RPC without exposing codes or claiming success", async () => {
    mocks.rpc.mockRejectedValue(new Error("Internal note"));
    await expect(setPromoPublic(form())).rejects.toThrow(
      "/ru/admin/subscriptions?notice=promoErr#promokodlar",
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

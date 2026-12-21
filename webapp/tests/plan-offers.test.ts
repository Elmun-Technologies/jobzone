import { afterEach, expect, it, vi } from "vitest";

import { getPlanOffers } from "@/lib/data/plan-offers";

const { rpc, configured } = vi.hoisted(() => ({
  rpc: vi.fn(),
  configured: vi.fn(() => true),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: configured }));

const row = {
  plan_code: "seeker_start",
  code: "APRIL20",
  percent_off: "20",
  list_price: "40000.00",
  amount: 32000,
  valid_until: "2099-05-01T00:00:00+05:00",
};
afterEach(() => vi.clearAllMocks());

it("uses the visitor RPC and accepts only fresh, well-formed offer amounts", async () => {
  rpc.mockResolvedValueOnce({
    data: [
      null,
      {},
      row,
      { ...row, plan_code: "unknown value" },
      { ...row, code: " " },
      { ...row, percent_off: "20%" },
      { ...row, amount: true },
      { ...row, amount: 18000 },
      { ...row, list_price: "Infinity" },
      { ...row, valid_until: "invalid" },
      { ...row, valid_until: "2002-05-01T00:00:00Z" },
    ],
  });
  expect(await getPlanOffers()).toEqual([
    {
      planCode: "seeker_start",
      code: "APRIL20",
      percentOff: 20,
      listPrice: 40000,
      amount: 32000,
      validUntil: row.valid_until,
    },
  ]);
  expect(rpc).toHaveBeenCalledWith("public_plan_offers");
});

it("falls back to the regular price when offline or before migration", async () => {
  configured.mockReturnValueOnce(false);
  expect(await getPlanOffers()).toEqual([]);
  expect(rpc).not.toHaveBeenCalled();
  rpc
    .mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } })
    .mockRejectedValueOnce(new Error("network"));
  expect(await getPlanOffers()).toEqual([]);
  expect(await getPlanOffers()).toEqual([]);
});

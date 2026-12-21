import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import PaidPage from "@/app/[locale]/employer/jobs/[id]/paid/page";

const { from, getUser } = vi.hoisted(() => ({
  from: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from }),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect(url: string) {
    throw new Error(url);
  },
}));
vi.mock("@/components/employer/paid-status", () => ({
  PaidStatusPoller: () => <span>polling</span>,
}));

const id = "11111111-1111-4111-8111-111111111111";
const order = "33333333-3333-4333-8333-333333333333";
const tier = "tier_brand";

function query(data: unknown, error: unknown = null) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
  };
}

function page(
  searchParams: Record<string, string | string[] | undefined> = { order, tier },
) {
  return PaidPage({
    params: Promise.resolve({ id, locale: "uz" }),
    searchParams: Promise.resolve(searchParams),
  });
}

beforeEach(() => {
  from.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: "owner" } } });
});
afterEach(cleanup);

it.each([
  ["pending", "confirmingTitle"],
  ["paid", "publishedTitle"],
  ["cancelled", "cancelledTitle"],
  ["refunded", "cancelledTitle"],
  ["unknown", "unverifiedTitle"],
  [null, "unverifiedTitle"],
])(
  "checks the exact order on a live job for status %s",
  async (status, heading) => {
    const job = query({ status: "open" });
    const purchase = query(status ? { status } : null);
    from.mockReturnValueOnce(job).mockReturnValueOnce(purchase);
    render(await page());
    expect(job.eq).toHaveBeenCalledWith("companies.owner_id", "owner");
    expect(from).toHaveBeenLastCalledWith("promotion_orders");
    expect(purchase.eq).toHaveBeenCalledWith("job_id", id);
    expect(purchase.eq).toHaveBeenCalledWith("id", order);
    expect(purchase.eq).toHaveBeenCalledWith("product_code", tier);
    expect(screen.getByRole("heading")).toHaveTextContent(heading!);
    expect(!!screen.queryByText("polling")).toBe(status === "pending");
  },
);

it.each([
  { order },
  { tier },
  { order: "invalid", tier },
  { order, tier: [tier, tier] },
  { order, tier: "bogus" },
])("does not treat a broken reference as a wallet payment", async (params) => {
  from.mockReturnValueOnce(query({ status: "open" }));
  render(await page(params));
  expect(screen.getByRole("heading")).toHaveTextContent("unverifiedTitle");
  expect(from).toHaveBeenCalledTimes(1);
});

it("keeps the wallet return working without a gateway reference", async () => {
  from.mockReturnValueOnce(query({ status: "open" }));
  render(await page({}));
  expect(screen.getByRole("heading")).toHaveTextContent("publishedTitle");
  expect(from).toHaveBeenCalledTimes(1);
});

it("shows the scheduled confirmation for a paid draft", async () => {
  from
    .mockReturnValueOnce(
      query({ status: "draft", publish_at: "2099-06-05T12:00:00Z" }),
    )
    .mockReturnValueOnce(query({ status: "paid" }));
  render(await page());
  expect(screen.getByRole("heading")).toHaveTextContent("scheduledTitle");
});

it("keeps the order reference through a sign-in", async () => {
  getUser.mockResolvedValueOnce({ data: { user: null } });
  await expect(page()).rejects.toThrow(
    "/uz/sign-in?next=" +
      encodeURIComponent(
        `/uz/employer/jobs/${id}/paid?order=${order}&tier=${tier}`,
      ),
  );
  expect(from).not.toHaveBeenCalled();
});

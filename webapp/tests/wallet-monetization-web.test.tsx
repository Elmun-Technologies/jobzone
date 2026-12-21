// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import uzMessages from "../messages/uz.json";
import { normalizeAppLocale, resolveSafeOrigin } from "../src/lib/safe-origin";

const {
  mockRpc,
  mockGetUser,
  mockInvoke,
  mockRedirect,
  mockRevalidatePath,
  mockRevalidateTag,
  mockUpdateTag,
  mockHeaders,
  mockHasSupabase,
} = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockGetUser: vi.fn(),
  mockInvoke: vi.fn(),
  mockRedirect: vi.fn((url: string) => {
    const err = new Error(`REDIRECT:${url}`);
    (err as Error & { digest?: string }).digest = `NEXT_REDIRECT;${url}`;
    throw err;
  }),
  mockRevalidatePath: vi.fn(),
  mockRevalidateTag: vi.fn(),
  mockUpdateTag: vi.fn(),
  mockHeaders: vi.fn(),
  mockHasSupabase: vi.fn(() => true),
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
  revalidateTag: mockRevalidateTag,
  updateTag: mockUpdateTag,
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mockHeaders,
}));

vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: mockHasSupabase,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mockGetUser },
    rpc: mockRpc,
    functions: { invoke: mockInvoke },
  }),
}));

import { PayForm } from "../src/components/employer/pay-form";
import { UpgradeForm } from "../src/components/employer/upgrade-form";
import {
  creditWallet,
  setOrderStatus,
  setProductPrice,
} from "../src/lib/actions/admin/finance";
import { payListing } from "../src/lib/actions/employer";
import { payTopUp } from "../src/lib/actions/wallet";

const VALID_JOB_ID = "11111111-1111-4111-8111-111111111111";
const VALID_COMPANY_ID = "22222222-2222-4222-8222-222222222222";
const VALID_ORDER_ID = "33333333-3333-4333-8333-333333333333";

function makeHeaders(map: Record<string, string>) {
  return {
    get(name: string) {
      return map[name.toLowerCase()] ?? null;
    },
  };
}

describe("resolveSafeOrigin & normalizeAppLocale", () => {
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  afterEach(() => {
    if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
  });

  it("extracts valid preview host and blocks injected path/credentials/schemes", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(
      resolveSafeOrigin(
        makeHeaders({
          "x-forwarded-proto": "https, http",
          host: "3000-sandbox.e2b.app",
        }),
      ),
    ).toBe("https://3000-sandbox.e2b.app");

    expect(
      resolveSafeOrigin(
        makeHeaders({
          "x-forwarded-proto": "javascript",
          host: "evil.example.com/phish",
        }),
      ),
    ).toBe("https://yollla.uz");

    expect(
      resolveSafeOrigin(
        makeHeaders({
          "x-forwarded-proto": "https",
          host: "victim@evil.example.com",
        }),
      ),
    ).toBe("https://yollla.uz");
  });

  it("prefers NEXT_PUBLIC_SITE_URL when set and normalizes locales strictly", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://yollla.uz/uz";
    expect(
      resolveSafeOrigin(makeHeaders({ host: "attacker.example.com" })),
    ).toBe("https://yollla.uz");

    expect(normalizeAppLocale("ru")).toBe("ru");
    expect(normalizeAppLocale("EN")).toBe("en");
    expect(normalizeAppLocale("../../evil")).toBe("uz");
  });
});

describe("wallet & listing payment server actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: "u-1" } } });
    mockHeaders.mockResolvedValue(
      makeHeaders({ "x-forwarded-proto": "https", host: "yollla.uz" }),
    );
    process.env.NEXT_PUBLIC_PAYME_MERCHANT_ID = "merchant-demo";
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
  });

  it.each(["payme", "click", "rahmat"])(
    "includes the exact order and product in the %s return URL",
    async (provider) => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://yollla.uz");
      vi.stubEnv("NEXT_PUBLIC_CLICK_MERCHANT_ID", "merchant");
      vi.stubEnv("NEXT_PUBLIC_CLICK_SERVICE_ID", "service");
      vi.stubEnv("NEXT_PUBLIC_RAHMAT_ENABLED", "1");
      mockRpc.mockResolvedValueOnce({
        data: [{ order_id: VALID_ORDER_ID, amount_uzs: 79900 }],
        error: null,
      });
      if (provider === "rahmat") {
        mockInvoke.mockResolvedValueOnce({
          data: { ok: true, checkout_url: "https://gateway.example/pay" },
          error: null,
        });
      }
      const fd = new FormData();
      fd.set("locale", "uz");
      fd.set("jobId", VALID_JOB_ID);
      fd.set("tier", "brand");
      fd.set("provider", provider);
      await expect(payListing({}, fd)).rejects.toThrow(/^REDIRECT:/);
      const returnUrl = `https://yollla.uz/uz/employer/jobs/${VALID_JOB_ID}/paid?order=${VALID_ORDER_ID}&tier=tier_brand`;
      const checkout = new URL(mockRedirect.mock.calls[0][0]);
      if (provider === "payme") {
        expect(atob(checkout.pathname.slice(1))).toContain(`;c=${returnUrl}`);
      } else if (provider === "click") {
        expect(checkout.searchParams.get("return_url")).toBe(returnUrl);
      } else {
        expect(mockInvoke).toHaveBeenCalledWith("rahmat-invoice", {
          body: { order_id: VALID_ORDER_ID, return_url: returnUrl },
        });
      }
    },
  );

  it("payListing(provider=wallet) calls buy_promotion, invalidates caches, and redirects to /paid", async () => {
    mockRpc.mockResolvedValueOnce({ data: "2027-12-04T00:00:00Z", error: null });

    const fd = new FormData();
    fd.set("locale", "ru");
    fd.set("jobId", VALID_JOB_ID);
    fd.set("tier", "brand");
    fd.set("provider", "wallet");

    await expect(payListing({}, fd)).rejects.toThrow(
      `REDIRECT:/ru/employer/jobs/${VALID_JOB_ID}/paid`,
    );
    expect(mockRpc).toHaveBeenCalledWith("buy_promotion", {
      p_job_id: VALID_JOB_ID,
      p_product_code: "tier_brand",
    });
    expect(mockRevalidateTag).toHaveBeenCalledWith("jobs", "max");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/ru/employer/wallet");
  });

  it("payListing(provider=wallet) maps insufficient_funds to insufficientWallet", async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "insufficient_funds" },
    });

    const fd = new FormData();
    fd.set("locale", "uz");
    fd.set("jobId", VALID_JOB_ID);
    fd.set("tier", "premium");
    fd.set("provider", "wallet");

    await expect(payListing({}, fd)).resolves.toEqual({
      error: "insufficientWallet",
    });
  });

  it("payTopUp rejects non-UUID companyId and builds safe Payme checkout URL", async () => {
    const badFd = new FormData();
    badFd.set("companyId", "not-a-uuid");
    badFd.set("amount", "50000");
    badFd.set("provider", "payme");
    await expect(payTopUp({}, badFd)).resolves.toEqual({ error: "amount" });

    mockRpc.mockResolvedValueOnce({
      data: [{ order_id: VALID_ORDER_ID, amount_uzs: 50000 }],
      error: null,
    });
    const goodFd = new FormData();
    goodFd.set("locale", "../../evil");
    goodFd.set("companyId", VALID_COMPANY_ID);
    goodFd.set("amount", "50000");
    goodFd.set("provider", "payme");

    await expect(payTopUp({}, goodFd)).rejects.toThrow(
      /^REDIRECT:https:\/\/checkout\.paycom\.uz\//,
    );
  });

  it("admin finance actions validate UUIDs/integers and invalidate jobs & pricing tags", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });

    const orderFd = new FormData();
    orderFd.set("locale", "uz");
    orderFd.set("id", VALID_ORDER_ID);
    orderFd.set("status", "paid");
    await setOrderStatus(orderFd);
    expect(mockUpdateTag).toHaveBeenCalledWith("jobs");

    const priceFd = new FormData();
    priceFd.set("locale", "en");
    priceFd.set("code", "job_post");
    priceFd.set("priceUzs", "79 000");
    priceFd.set("isActive", "1");
    await setProductPrice(priceFd);
    expect(mockUpdateTag).toHaveBeenCalledWith("pricing");

    const fracFd = new FormData();
    fracFd.set("locale", "../../evil");
    fracFd.set("companyId", VALID_COMPANY_ID);
    fracFd.set("kind", "bonus");
    fracFd.set("reason", "Promo");
    fracFd.set("amountUzs", "100.5");
    await expect(creditWallet(fracFd)).rejects.toThrow(
      "REDIRECT:/uz/admin/finance?notice=err",
    );
  });
});

describe("PayForm & UpgradeForm wallet option", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows Hamyon CTA when wallet covers selected tier and hides it when tier exceeds balance", () => {
    render(
      <NextIntlClientProvider locale="uz" messages={uzMessages}>
        <PayForm jobId={VALID_JOB_ID} walletBalanceUzs={85_000} />
      </NextIntlClientProvider>,
    );

    // Default tier is Brend (79 900 <= 85 000) -> Hamyon button visible!
    expect(
      screen.getByRole("button", { name: /Hamyon \(85\s000\ssoʻm\)/i }),
    ).toBeTruthy();

    // Switch to Premium (99 900 > 85 000) -> Hamyon button disappears!
    fireEvent.click(screen.getByRole("button", { name: /Premium/i }));
    expect(screen.queryByRole("button", { name: /Hamyon/i })).toBeNull();
  });

  it("renders Hamyon CTA in UpgradeForm when balance covers upgrade price", () => {
    render(
      <NextIntlClientProvider locale="uz" messages={uzMessages}>
        <UpgradeForm
          jobId={VALID_JOB_ID}
          currentTier="brand"
          walletBalanceUzs={120_000}
        />
      </NextIntlClientProvider>,
    );

    expect(
      screen.getByRole("button", { name: /Hamyon \(120\s000\ssoʻm\)/i }),
    ).toBeTruthy();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  invoke: vi.fn(),
  getUser: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "yollla.uz" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: mocks.rpc,
    auth: { getUser: mocks.getUser },
    functions: { invoke: mocks.invoke },
  }),
}));

import { paySubscription, startTrial } from "@/lib/actions/subscription";
import {
  addedFeatures,
  FEATURE_ORDER,
  LIVE_FEATURES,
  planFeatures,
  subscriptionErrorOf,
  TOTAL_LIMIT_FEATURES,
  toPlan,
  type Plan,
} from "@/lib/subscriptions";

const plan = (
  code: string,
  rank: number,
  entitlements: Record<string, boolean | number>,
): Plan =>
  toPlan({
    code,
    audience: "seeker",
    rank,
    name: code,
    price_uzs: rank * 25000,
    entitlements,
  });

describe("plan features", () => {
  const free = plan("seeker_free", 0, { saved_searches: 2 });
  const start = plan("seeker_start", 1, {
    early_access: true,
    saved_searches: -1,
    instant_alerts: true,
  });
  const plus = plan("seeker_plus", 2, {
    early_access: true,
    saved_searches: -1,
    instant_alerts: true,
    resume_views: true,
  });

  it("lists in the catalog order, marks what is live, skips what is off", () => {
    const f = planFeatures(
      toPlan({
        code: "employer_x",
        audience: "employer",
        rank: 1,
        name: "X",
        price_uzs: 100000,
        entitlements: {
          analytics: true,
          old_feature: true,
          applicant_filters: true,
          vetted_shortlist: false,
        },
      }),
    );
    // A key the catalog does not list (a dropped one, 0120) is never shown.
    expect(f.map((x) => x.key)).toEqual(["applicant_filters", "analytics"]);
    expect(f.every((x) => x.live)).toBe(true);
  });

  it("enforces every catalog feature", () => {
    // Nothing a plan sells is "coming soon" any more (0119/0120).
    for (const keys of Object.values(FEATURE_ORDER)) {
      for (const k of keys) expect(LIVE_FEATURES.has(k)).toBe(true);
    }
  });

  it("lists the features the database enforces as live", () => {
    // Mobile twin: kLivePlanFeatures (subscription_plan.dart).
    expect([...LIVE_FEATURES].sort()).toEqual([
      "ai_screening",
      "analytics",
      "applicant_filters",
      "application_priority",
      "brand_listings",
      "candidate_contacts",
      "candidate_invites",
      "early_access",
      "fast_verification",
      "instant_alerts",
      "premium_collections",
      "premium_employer",
      "premium_listings",
      "resume_broadcast",
      "resume_priority",
      "resume_views",
      "saved_searches",
      "screening_autosort",
      "verified_shortlist",
      "vetted_shortlist",
    ]);
    expect(TOTAL_LIMIT_FEATURES.has("saved_searches")).toBe(true);
  });

  it("reads -1 as unlimited and a number as a monthly limit", () => {
    expect(planFeatures(free)[0].value).toEqual({ kind: "limit", count: 2 });
    expect(
      planFeatures(start).find((x) => x.key === "saved_searches")?.value,
    ).toEqual({
      kind: "unlimited",
    });
  });

  it("shows a plan only what it adds over the one below", () => {
    expect(addedFeatures(plus, start).map((x) => x.key)).toEqual([
      "resume_views",
    ]);
    // A larger limit counts as added; the same one does not.
    expect(addedFeatures(start, free).map((x) => x.key)).toEqual([
      "early_access",
      "instant_alerts",
      "saved_searches",
    ]);
  });
});

describe("subscriptionErrorOf", () => {
  it("maps the database refusals", () => {
    expect(subscriptionErrorOf("promo_used_up")).toBe("promoUsedUp");
    expect(subscriptionErrorOf("promo_already_used")).toBe("promoUsed");
    expect(subscriptionErrorOf("trial_used")).toBe("trialUsed");
    expect(subscriptionErrorOf("insufficient_funds")).toBe("insufficientFunds");
    expect(subscriptionErrorOf("boom")).toBe("unknown");
  });
});

function form(fields: Record<string, string>) {
  const fd = new FormData();
  fd.set("locale", "uz");
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("paySubscription", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.invoke.mockReset();
    mocks.redirect.mockClear();
    mocks.getUser
      .mockReset()
      .mockResolvedValue({ data: { user: { id: "u1" } } });
    vi.stubEnv("NEXT_PUBLIC_PAYME_MERCHANT_ID", "M1");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://yollla.uz");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses an unknown provider or a malformed code before the database", async () => {
    await expect(
      paySubscription({}, form({ plan: "seeker_start", provider: "cash" })),
    ).resolves.toEqual({
      error: "unknown",
    });
    await expect(
      paySubscription(
        {},
        form({ plan: "seeker_start", provider: "payme", promo: "a b!" }),
      ),
    ).resolves.toEqual({ error: "promoInvalid" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("asks a guest to sign in", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(
      paySubscription({}, form({ plan: "seeker_start", provider: "payme" })),
    ).resolves.toEqual({
      error: "signedOut",
    });
  });

  it("orders at the database price with the code and sends the payer to Payme", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ order_id: "ord-1", amount_uzs: 20000 }],
      error: null,
    });
    await expect(
      paySubscription(
        {},
        form({ plan: "seeker_start", provider: "payme", promo: " yollla20 " }),
      ),
    ).rejects.toThrow(/REDIRECT:https:\/\/checkout\.paycom\.uz\//);
    expect(mocks.rpc).toHaveBeenCalledWith("create_subscription_order", {
      p_plan_code: "seeker_start",
      p_promo_code: "YOLLLA20",
    });
    const url = String(mocks.redirect.mock.calls[0][0]);
    expect(atob(url.split("/").pop()!)).toBe(
      "m=M1;ac.order_id=ord-1;a=2000000;c=https://yollla.uz/uz/account/tarif?paid=1",
    );
  });

  it("reports a code the database refuses", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "promo_expired" },
    });
    await expect(
      paySubscription(
        {},
        form({ plan: "seeker_start", provider: "payme", promo: "OLD" }),
      ),
    ).resolves.toEqual({ error: "promoExpired" });
  });

  it("says so when the chosen checkout is not configured", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ order_id: "ord-1", amount_uzs: 25000 }],
      error: null,
    });
    await expect(
      paySubscription({}, form({ plan: "seeker_start", provider: "click" })),
    ).resolves.toEqual({
      error: "noGateway",
    });
  });

  it("pays from the Hamyon in one call", async () => {
    mocks.rpc.mockResolvedValue({ data: "2027-01-12T00:00:00Z", error: null });
    await expect(
      paySubscription({}, form({ plan: "employer_start", provider: "wallet" })),
    ).rejects.toThrow("REDIRECT:/uz/account/tarif?paid=wallet");
    expect(mocks.rpc).toHaveBeenCalledWith("buy_subscription", {
      p_plan_code: "employer_start",
      p_promo_code: null,
    });
  });
});

describe("startTrial", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.getUser
      .mockReset()
      .mockResolvedValue({ data: { user: { id: "u1" } } });
  });

  it("starts it, or says it was used", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "x", error: null });
    await expect(
      startTrial({}, form({ plan: "seeker_start" })),
    ).rejects.toThrow("REDIRECT:/uz/account/tarif?paid=trial");
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "trial_used" },
    });
    await expect(
      startTrial({}, form({ plan: "seeker_start" })),
    ).resolves.toEqual({
      error: "trialUsed",
    });
  });
});

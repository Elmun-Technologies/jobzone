import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import CheckoutPage from "@/app/[locale]/tariflar/[plan]/page";
import { CheckoutForm } from "@/components/tariffs/checkout-form";
import type { PlanOffer } from "@/lib/data/plan-offers";

const m = vi.hoisted(() => ({
  check: vi.fn(),
  pay: vi.fn(),
  offers: vi.fn(),
  user: vi.fn(),
  mine: vi.fn(),
  translate: Object.assign(
    (key: string, vars?: { amount?: string; days?: number }) =>
      [key, vars?.amount ?? vars?.days].filter(Boolean).join(" "),
    { has: () => true, rich: () => null },
  ),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => m.translate,
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async () => m.translate,
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/lib/actions/subscription", () => ({
  checkPromo: m.check,
  paySubscription: m.pay,
  startTrial: vi.fn(),
}));
vi.mock("@/lib/auth/user", () => ({ getCurrentUser: m.user }));
vi.mock("@/lib/data/employer", () => ({
  getMyRole: async () => "job_seeker",
  getMyCompany: async () => null,
}));
vi.mock("@/lib/data/subscriptions", () => ({
  getMySubscription: m.mine,
  getPlans: async () => [
    {
      code: "seeker_plus",
      rank: 2,
      name: "Plus",
      audience: "seeker",
      priceUzs: 50000,
      durationDays: 45,
      trialDays: 7,
      entitlements: { saved_searches: 12 },
    },
  ],
  getSubscriptionSettings: async () => ({
    enabled: true,
    premiumSalaryUzs: 5000000,
    earlyAccessHours: 48,
  }),
}));
vi.mock("@/lib/data/wallet", () => ({ getWallet: vi.fn() }));
vi.mock("@/lib/data/plan-offers", () => ({ getPlanOffers: m.offers }));
vi.mock("@/lib/payments/gateway", () => ({
  availableProviders: () => ["payme"],
}));
vi.mock("@/components/tariffs/plan-card", () => ({
  formatUzs: (n: number) => String(n),
  PlanMark: () => null,
  FeatureRow: ({ feature }: { feature: { value: { count: number } } }) => (
    <li>Quota {feature.value.count}</li>
  ),
}));

const offer: PlanOffer = {
  planCode: "seeker_plus",
  code: "APRIL20",
  percentOff: 20,
  amount: 40000,
  listPrice: 50000,
  validUntil: "2099-05-01T00:00:00Z",
};
const page = () =>
  CheckoutPage({
    params: Promise.resolve({ locale: "en", plan: offer.planCode }),
  });
const form = (data: PlanOffer) => (
  <CheckoutForm
    plan={offer.planCode}
    offer={data}
    providers={["payme"]}
    walletBalanceUzs={null}
    priceUzs={50000}
    trialDays={0}
  />
);
const pay = () => screen.getByRole("button", { name: /checkout.pay / });
const input = () => screen.getByLabelText("checkout.promo");
const applied = () =>
  document.querySelector<HTMLInputElement>('input[name="promo"]')!.value;
const edit = (value: string) =>
  fireEvent.change(input(), { target: { value } });
const apply = () => fireEvent.click(screen.getByText("checkout.promoApply"));
beforeEach(() => {
  vi.clearAllMocks();
  m.mine.mockResolvedValue({
    rank: 0,
    enabled: true,
    trialAvailable: true,
    audience: "seeker",
  });
  m.user.mockResolvedValue({ id: "member" });
  m.offers.mockResolvedValue([offer]);
  m.pay.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("shows actual duration, quota and trial, then checks the automatic price before payment", async () => {
  render(await page());
  expect(screen.getByText("Quota 12")).toBeInTheDocument();
  expect(screen.getByText(/checkout.period 45/)).toBeInTheDocument();
  expect(screen.getByText("checkout.trialTitle 7")).toBeInTheDocument();
  expect(input()).toHaveValue(offer.code);
  expect(pay()).toHaveTextContent("40 000 UZS");
  m.check.mockResolvedValueOnce({ ok: true, percentOff: 20, amountUzs: 40000 });
  fireEvent.click(pay());
  await waitFor(() => expect(m.pay).toHaveBeenCalledOnce());
  expect(m.check).toHaveBeenCalledWith(offer.planCode, offer.code);
  expect(m.pay.mock.calls[0][1].get("promo")).toBe(offer.code);
});

it("does not expose a personalized discount to a guest or to the wrong audience", async () => {
  m.user.mockResolvedValueOnce(null);
  render(await page());
  expect(screen.getByText("checkout.signInCta")).toHaveAttribute(
    "href",
    "/sign-in?next=%2Fen%2Ftariflar%2Fseeker_plus",
  );
  cleanup();
  m.mine.mockResolvedValueOnce({ audience: "employer", enabled: true });
  render(await page());
  expect(screen.getByText("checkout.wrongSeeker")).toBeInTheDocument();
  expect(m.offers).not.toHaveBeenCalled();
});

it.each([
  [1, "upgradeNow"],
  [2, "extend"],
  [3, "downgradeLater"],
] as const)(
  "explains rank %i timing and suppresses a repeated trial",
  async (rank, key) => {
    m.mine.mockResolvedValueOnce({
      rank,
      enabled: true,
      trialAvailable: true,
      audience: "seeker",
    });
    render(await page());
    expect(screen.getByText("checkout." + key)).toBeInTheDocument();
    expect(screen.queryByText("checkout.trialCta")).toBeNull();
  },
);

it("invalidates a stale response on edit and preserves a checked manual code on refresh", async () => {
  const { rerender } = render(form(offer));
  let finish!: (result: unknown) => void;
  m.check.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  edit("other");
  expect(applied()).toBe("");
  apply();
  expect(pay()).toBeDisabled();
  edit("new10");
  await act(async () => finish({ ok: true, percentOff: 25, amountUzs: 37500 }));
  expect(applied()).toBe("");
  expect(pay()).toBeDisabled();
  m.check.mockResolvedValueOnce({ ok: true, percentOff: 10, amountUzs: 45000 });
  apply();
  await waitFor(() => expect(applied()).toBe("NEW10"));
  rerender(form({ ...offer, code: "REPLACED" }));
  expect(applied()).toBe("NEW10");
  expect(pay()).toHaveTextContent("45 000 UZS");
});

it("blocks an expired offer until removed, with no silent full-price payment", async () => {
  vi.useFakeTimers();
  render(
    form({ ...offer, validUntil: new Date(Date.now() + 500).toISOString() }),
  );
  expect(applied()).toBe(offer.code);
  await act(() => vi.advanceTimersByTimeAsync(600));
  expect(applied()).toBe("");
  expect(screen.getByRole("alert")).toHaveTextContent("errors.promoExpired");
  expect(pay()).toBeDisabled();
  fireEvent.click(screen.getByText("checkout.removePromo"));
  expect(pay()).toBeEnabled();
  expect(pay()).toHaveTextContent("50 000 UZS");
  expect(m.pay).not.toHaveBeenCalled();
});

it("stops if the server-side discount changes after preview", async () => {
  render(form(offer));
  m.check.mockResolvedValueOnce({ ok: true, percentOff: 10, amountUzs: 45000 });
  fireEvent.click(pay());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "checkout.priceChanged",
  );
  expect(pay()).toBeDisabled();
  expect(m.pay).not.toHaveBeenCalled();
});

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { TariffShowcase } from "@/components/tariffs/tariff-showcase";
import type { Plan } from "@/lib/subscriptions";
import {
  countdown,
  matchingPlan,
  nextUpgrade,
  priceView,
} from "@/lib/plan-guidance";
import en from "../messages/en.json";

vi.mock("@/i18n/navigation", () => ({ Link: "a" }));
vi.mock("next/image", () => ({ default: () => null }));

const now = Date.parse("2026-05-01T10:00:00Z");
function row(
  code: string,
  name: string,
  rank: number,
  entitlements: Plan["entitlements"],
): Plan {
  return {
    code,
    name,
    rank,
    audience: code.startsWith("employer") ? "employer" : "seeker",
    priceUzs: rank * 25000,
    durationDays: 25,
    trialDays: rank === 1 ? 7 : 0,
    entitlements,
  };
}
const seeker = [
  row("seeker_free", "Bepul", 0, { saved_searches: 2 }),
  row("seeker_start", "Start", 1, { saved_searches: -1, early_access: true }),
  row("seeker_plus", "Plus", 2, {
    saved_searches: -1,
    early_access: true,
    resume_views: true,
  }),
  row("seeker_pro", "Pro", 3, {
    saved_searches: -1,
    early_access: true,
    resume_views: true,
    resume_broadcast: 15,
  }),
];
const employer = [
  row("employer_free", "Bepul", 0, { candidate_contacts: 3 }),
  row("employer_start", "Start", 1, { candidate_contacts: 20 }),
  row("employer_business", "Business", 2, { candidate_contacts: 95 }),
  row("employer_pro", "Pro", 3, { candidate_contacts: -1 }),
];
const discount = {
  planCode: "seeker_start",
  code: "SAVE20",
  percentOff: 20,
  listPrice: 25000,
  amount: 20000,
  validUntil: new Date(now + 2200).toISOString(),
};
function mount(overrides: Partial<ComponentProps<typeof TariffShowcase>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TariffShowcase
        plans={seeker}
        initialTime={now}
        audience="seeker"
        account={null}
        current={null}
        canTrial
        enabled
        offers={[]}
        vars={{ salary: "6 000 000 UZS", hours: 36 }}
        {...overrides}
      />
    </NextIntlClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("uses the exact, non-renewing term, including changes to price and duration", () => {
  expect(priceView(seeker[1], discount)).toEqual({ amount: 20000, daily: 800 });
  expect(priceView({ ...seeker[1], priceUzs: 26000 }, discount)).toEqual({
    amount: 26000,
    daily: 1040,
  });
  expect(priceView(seeker[2], discount).amount).toBe(50000);
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Per day" }));
  const start = within(screen.getByRole("article", { name: "Start" }));
  expect(start.getByText(/≈ 1 000/)).toBeInTheDocument();
  expect(start.getByText("25 000 UZS for 25 days")).toBeInTheDocument();
  expect(start.getByRole("link")).toHaveAttribute(
    "href",
    "/tariflar/seeker_start",
  );
});

it("expires a real promotion in place and never restarts its clock", () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  expect(countdown(new Date(now + 90061000).toISOString(), now)).toEqual({
    days: 1,
    hours: 1,
    minutes: 1,
    seconds: 1,
  });
  mount({ offers: [discount] });
  expect(screen.getByRole("timer")).toBeInTheDocument();
  expect(screen.getByText("20% off")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(3000));
  expect(screen.queryByRole("timer")).toBeNull();
  expect(screen.queryByText("20% off")).toBeNull();
  expect(screen.getByText("25 000")).toBeInTheDocument();
});

it("hides checkout, trials and countdowns while sales are disabled and leaves free actions open", () => {
  const { container } = mount({ enabled: false, offers: [discount] });
  expect(container.querySelector('a[href^="/tariflar/"]')).toBeNull();
  expect(screen.queryByRole("timer")).toBeNull();
  expect(screen.queryByText("7 days free")).toBeNull();
  expect(container.querySelector('a[href="/jobs"]')).toBeInTheDocument();
});

it("does not promote a second trial or a purchase for a different audience", () => {
  const { container } = mount({
    account: "employer",
    canTrial: false,
    offers: [discount],
  });
  expect(screen.queryByRole("timer")).toBeNull();
  expect(container.querySelector('a[href^="/tariflar/"]')).toBeNull();
  expect(screen.getAllByText("Plans for your account").length).toBeGreaterThan(
    0,
  );
});

it("compares upgrades with the actual subscription, keeps renewal and avoids a duplicate trial", () => {
  mount({ account: "seeker", current: "seeker_plus", canTrial: false });
  expect(screen.getByText(en.tariffs.mine.renew)).toHaveAttribute(
    "href",
    "/tariflar/seeker_plus",
  );
  expect(screen.getByText("Upgrade to Pro")).toHaveAttribute(
    "href",
    "/tariflar/seeker_pro",
  );
  expect(screen.getByText("Choose for later")).toHaveAttribute(
    "href",
    "/tariflar/seeker_start",
  );
  expect(screen.queryByText("7 days free")).toBeNull();
  expect(nextUpgrade(seeker, seeker[3])).toBeUndefined();
});

it("recommends the first plan supporting the chosen outcome", () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Which plan fits me?" }));
  fireEvent.change(screen.getByRole("combobox"), {
    target: { value: "resume_views" },
  });
  expect(screen.getByText("Plus covers your needs")).toBeInTheDocument();
  expect(screen.getByText("Your match")).toBeInTheDocument();
  expect(matchingPlan(seeker, "missing")).toBeUndefined();
});

it("respects configured contact limits, including the free tier and unlimited", () => {
  mount({ plans: employer, audience: "employer" });
  fireEvent.click(screen.getByRole("button", { name: "Which plan fits me?" }));
  expect(screen.getByText("20 → 95 a month")).toBeInTheDocument();
  const field = screen.getByRole("textbox");
  for (const [value, name] of [
    ["3", "Free"],
    ["20", "Start"],
    ["21", "Business"],
    ["96", "Pro"],
  ]) {
    fireEvent.change(field, { target: { value } });
    expect(screen.getByText(name + " covers your needs")).toBeInTheDocument();
  }
});

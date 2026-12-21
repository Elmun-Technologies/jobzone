import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";

import { PlanComparison } from "@/components/tariffs/plan-comparison";
import { LIVE_FEATURES, type Plan } from "@/lib/subscriptions";
import en from "../messages/en.json";
import ru from "../messages/ru.json";
import uz from "../messages/uz.json";

const vars = { salary: "6 500 000 UZS", hours: 36 };
const messages = { en, uz, ru };

function plan(rank: number, entitlements: Plan["entitlements"]): Plan {
  const name = ["Free", "Start", "Plus", "Pro"][rank];
  return {
    audience: "seeker",
    code: "seeker_" + name.toLowerCase(),
    rank,
    name,
    priceUzs: rank * 25000,
    durationDays: 30,
    trialDays: 0,
    entitlements,
  };
}

const plans = [
  plan(0, { saved_searches: 2, early_access: false, instant_alerts: true }),
  plan(1, { saved_searches: 2, early_access: true, instant_alerts: true }),
  plan(2, {
    saved_searches: 5,
    early_access: true,
    instant_alerts: true,
    resume_broadcast: 3,
  }),
  plan(3, {
    saved_searches: -1,
    early_access: true,
    instant_alerts: true,
    resume_broadcast: 10,
  }),
];

function mount(list = plans, locale: keyof typeof messages = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <PlanComparison plans={list} vars={vars} />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("compares every plan in order with accessible flags, totals, and monthly limits", () => {
  mount();
  const table = screen.getByRole("table", { name: "Compare plans" });
  const headings = within(table).getAllByRole("columnheader");
  expect(headings.map((h) => h.textContent)).toEqual([
    "Features",
    "Free",
    "Start",
    "Plus",
    "Pro",
  ]);
  const rows = within(table).getAllByRole("row").slice(1);
  const values = rows.map((row) =>
    within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent),
  );
  expect(values).toEqual([
    ["Not included", "Included", "Included", "Included"],
    ["Included", "Included", "Included", "Included"],
    ["Up to 2", "Up to 2", "Up to 5", "Unlimited"],
    ["Not included", "Not included", "3 a month", "10 a month"],
  ]);
});

it("filters only equal rows, preserves different limits and keeps the filter on reopen", () => {
  mount();
  const toggle = screen.getByRole("switch", { name: "Show only differences" });
  fireEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(screen.queryByText("Instant alerts")).not.toBeInTheDocument();
  expect(screen.getByText("Saved searches")).toBeVisible();
  expect(screen.getByText("Résumé sending")).toBeVisible();
  const collapse = screen.getByRole("button", { name: "Compare plans" });
  fireEvent.click(collapse);
  expect(collapse).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  fireEvent.click(collapse);
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  expect(screen.getByText("Instant alerts")).toBeVisible();
});

it.each(["uz", "ru", "en"] as const)(
  "shows %s feature help with live settings",
  (locale) => {
    mount(plans, locale);
    const t = createTranslator({ locale, messages: messages[locale] });
    const label = screen.getByRole("button", {
      name: t("tariffs.features.early_access.title", vars),
    });
    const detail = document.getElementById(
      label.getAttribute("aria-controls")!,
    );
    expect(detail).not.toBeVisible();
    fireEvent.click(label);
    expect(label).toHaveAttribute("aria-expanded", "true");
    expect(detail).toBeVisible();
    expect(detail).toHaveTextContent(vars.salary);
    expect(detail).toHaveTextContent(String(vars.hours));
    fireEvent.click(label);
    expect(detail).not.toBeVisible();
  },
);

it("keeps unavailable benefits distinct from live ones and omits prefiltered rows", () => {
  vi.spyOn(LIVE_FEATURES, "has").mockReturnValue(false);
  const employer = [
    plan(0, {}),
    plan(1, { analytics: true, candidate_contacts: 7, ai_screening: false }),
  ].map((p) => ({ ...p, audience: "employer" as const }));
  mount(employer);
  expect(screen.getAllByText("Coming soon")).toHaveLength(2);
  expect(screen.getByText("7 a month")).toBeVisible();
  expect(screen.queryByText("Included")).not.toBeInTheDocument();
  expect(screen.queryByText("AI screening interviews")).not.toBeInTheDocument();
});

it("explains an empty differences list and lets the user recover", () => {
  mount([plan(0, { saved_searches: 1 }), plan(1, { saved_searches: 1 })]);
  const toggle = screen.getByRole("switch");
  fireEvent.click(toggle);
  expect(screen.getByRole("status")).toHaveTextContent(
    "These plans include the same features.",
  );
  fireEvent.click(toggle);
  expect(screen.getByRole("table")).toBeVisible();
});

it("omits an empty comparison or a single active plan", () => {
  expect(mount([]).container).toBeEmptyDOMElement();
  expect(mount(plans.slice(0, 1)).container).toBeEmptyDOMElement();
});

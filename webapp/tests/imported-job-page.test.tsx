import { cleanup, render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import JobDetailsPage from "@/app/[locale]/jobs/[id]/page";
import { getPublicJobById } from "@/lib/data/jobs";
import type { Job } from "@/lib/data/types";

import uz from "../messages/uz.json";
import { makeJob } from "./fixtures";

vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async (namespace: "jobs" | "landingPage") =>
    createTranslator({ locale: "uz", messages: uz, namespace }),
}));
vi.mock("@/lib/data/jobs", () => ({ getPublicJobById: vi.fn() }));
const claimable = vi.hoisted(() => vi.fn(async () => false));
vi.mock("@/lib/data/companies", () => ({
  getCompanyById: async () => null,
  isCompanyClaimable: claimable,
}));
vi.mock("@/components/companies/claim-offer", () => ({
  ClaimOffer: ({ companyId }: { companyId: string | null }) => (
    <p data-testid="claim">{companyId ?? "none"}</p>
  ),
}));
vi.mock("@/lib/data/employer-plan", () => ({
  isPremiumEmployer: async () => false,
}));
vi.mock("@/i18n/navigation", () => ({ Link: "a" }));
vi.mock("@/components/jobs/apply-cta", () => ({
  ApplyCta: () => <button>Apply</button>,
}));
vi.mock("@/components/jobs/bookmark-button", () => ({
  BookmarkButton: () => null,
}));
vi.mock("@/components/jobs/interest-view", () => ({
  InterestView: () => null,
}));
vi.mock("@/components/jobs/job-view-beacon", () => ({
  JobViewBeacon: () => null,
}));
vi.mock("@/components/analytics/page-event", () => ({ PageEvent: () => null }));
vi.mock("@/components/auth/employer-only", () => ({
  EmployerOnly: () => null,
}));
vi.mock("@/components/reports/report-button", () => ({
  ReportButton: () => null,
}));

afterEach(cleanup);

const imported = {
  sourceUrl: "https://t.me/public_jobs/41",
  sourceName: "Public jobs",
};

async function vacancy(fields: Partial<Job>) {
  const job = makeJob(fields);
  vi.mocked(getPublicJobById).mockResolvedValue(job);
  const params = Promise.resolve({ locale: "uz", id: job.id });
  return render(await JobDetailsPage({ params })).container;
}

describe("public vacancy actions", () => {
  it("offers the profile to its owner on imported vacancies only", async () => {
    claimable.mockResolvedValueOnce(true);
    let page = await vacancy(imported);
    expect(page.querySelector('[data-testid="claim"]')).toHaveTextContent("c1");
    cleanup();
    // The advert names no employer: there is no profile to take.
    page = await vacancy(imported);
    expect(page.querySelector('[data-testid="claim"]')).toHaveTextContent(
      "none",
    );
    cleanup();
    page = await vacancy({ ...imported, sourceUrl: null });
    expect(page.querySelector('[data-testid="claim"]')).toBeNull();
  });

  it("links only to direct employer contacts on desktop and mobile", async () => {
    const page = await vacancy({
      ...imported,
      sourceContact: "@sahro_hr",
      contactPhone: "+998 90 123 45 67",
    });
    expect(page.innerHTML).not.toContain(imported.sourceUrl);
    expect(page).not.toHaveTextContent(imported.sourceName);
    expect(page).not.toHaveTextContent(uz.jobs.noContact);
    // The bar on a phone: call first, then Telegram.
    expect(
      [...page.querySelectorAll("[data-bottom-bar] a")].map((a) =>
        a.getAttribute("href"),
      ),
    ).toEqual(["tel:+998901234567", "https://t.me/sahro_hr"]);
    expect(
      page.querySelectorAll('a[href="https://t.me/sahro_hr"]'),
    ).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
  });

  it.each([null, "https://t.me/public_jobs/41"])(
    "never falls back to the original post or an apply bar for contact %s",
    async (sourceContact) => {
      const page = await vacancy({ ...imported, sourceContact });
      expect(page.innerHTML).not.toContain(imported.sourceUrl);
      expect(page.querySelector("[data-bottom-bar]")).toBeNull();
      expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
      expect(page).not.toHaveTextContent(uz.jobs.closerTitle);
      expect(page).toHaveTextContent(uz.jobs.noContact);
    },
  );

  it("keeps phone-only imports reachable without an empty attribution", async () => {
    const page = await vacancy({
      sourceUrl: "https://jobs.example.org/32",
      contactPhone: "+998901234567",
    });
    expect(page).not.toHaveTextContent(uz.jobs.noContact);
    expect(
      page.querySelector('[data-bottom-bar] a[href="tel:+998901234567"]'),
    ).toBeInTheDocument();
    expect(
      page.querySelector('a[href="https://jobs.example.org/32"]'),
    ).toBeNull();
  });

  it("retains the normal application flow for native jobs", async () => {
    const page = await vacancy({});
    expect(page.querySelector("[data-bottom-bar]")).toHaveTextContent("Apply");
  });
});

import { cleanup, render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import JobMatchesPage from "@/app/[locale]/employer/jobs/[id]/matches/page";
import { CandidateVacancies } from "@/components/employer/candidate-vacancies";
import en from "../messages/en.json";
import ru from "../messages/ru.json";
import uz from "../messages/uz.json";

const mocks = vi.hoisted(() => ({
  employer: vi.fn(),
  company: vi.fn(),
  vacancy: vi.fn(),
  local: vi.fn(),
  shortlist: vi.fn(),
  area: vi.fn(),
  quota: vi.fn(),
  locale: "uz" as "uz" | "ru" | "en",
}));
const messages = { uz, ru, en };
vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async (namespace: "employer") =>
    createTranslator({
      locale: mocks.locale,
      messages: messages[mocks.locale],
      namespace,
    }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("@/lib/auth/require-employer", () => ({
  requireEmployer: mocks.employer,
}));
vi.mock("@/lib/data/employer", () => ({ getMyCompany: mocks.company }));
vi.mock("@/lib/data/employer-applicants", () => ({
  getJobTitleAndCompany: mocks.vacancy,
  getRecommendedCandidates: mocks.local,
}));
vi.mock("@/lib/data/employer-plan", () => ({
  getEmployerQuota: mocks.quota,
  getShortlist: mocks.shortlist,
}));
vi.mock("@/lib/local-area-server", () => ({ readLocalArea: mocks.area }));
vi.mock("@/components/geo/local-area-picker", () => ({
  LocalAreaPicker: () => <button>Pick area</button>,
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/components/employer/invite-button", () => ({
  InviteButton: ({
    jobId,
    candidateId,
  }: {
    jobId: string;
    candidateId: string;
  }) => <button>{`Invite ${candidateId} to ${jobId}`}</button>,
}));
vi.mock("@/components/chat/message-button", () => ({
  MessageButton: ({ profileId }: { profileId: string }) => (
    <button>{`Chat ${profileId}`}</button>
  ),
}));

const vacancy = {
  title: "Oshpaz",
  companyId: "mine",
  canHunt: true,
  workplace: "Andijon, Asaka",
};
function matches(list?: string) {
  return JobMatchesPage({
    params: Promise.resolve({ locale: mocks.locale, id: "job-1" }),
    searchParams: Promise.resolve({ list }),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.locale = "uz";
  mocks.company.mockResolvedValue({ id: "mine" });
  mocks.vacancy.mockResolvedValue(vacancy);
  mocks.area.mockResolvedValue({
    region: "Samarqand",
    district: "Urgut",
    lat: 39.45,
    lng: 67.21,
  });
  mocks.quota.mockResolvedValue({
    invites: { used: 1, quota: 3 },
    contacts: { used: 0, quota: null },
  });
  mocks.local.mockResolvedValue([]);
});
afterEach(cleanup);

describe("finding candidates by vacancy", () => {
  it.each(["uz", "ru", "en"] as const)(
    "links the employer inbox to the right vacancy in %s",
    async (locale) => {
      mocks.locale = locale;
      const t = messages[locale].employer.hunt;
      render(
        await CandidateVacancies({
          vacancies: [
            { id: "job-1", title: vacancy.title, workplace: vacancy.workplace },
          ],
        }),
      );
      expect(screen.getByRole("heading", { name: t.find })).toBeVisible();
      expect(
        screen.getByRole("link", { name: /Oshpaz.*Asaka/ }),
      ).toHaveAttribute("href", "/employer/jobs/job-1/matches");
    },
  );
  it("checks ownership before reading any local area or recommendations", async () => {
    mocks.vacancy.mockResolvedValue({
      ...vacancy,
      companyId: "not-mine",
      workplace: null,
    });
    await expect(matches()).rejects.toThrow("404");
    expect(mocks.employer).toHaveBeenCalledWith("uz");
    expect(mocks.area).not.toHaveBeenCalled();
    expect(mocks.local).not.toHaveBeenCalled();
    expect(mocks.quota).not.toHaveBeenCalled();
  });
  it("routes an employer with no company to onboarding", async () => {
    mocks.company.mockResolvedValue(null);
    await expect(matches()).rejects.toThrow("/uz/employer/onboarding");
    expect(mocks.local).not.toHaveBeenCalled();
  });
  it("does not offer invites for a closed, blocked or expired vacancy", async () => {
    mocks.vacancy.mockResolvedValue({ ...vacancy, canHunt: false });
    render(await matches());
    expect(screen.getByText(uz.employer.hunt.openOnly)).toBeVisible();
    expect(mocks.local).not.toHaveBeenCalled();
  });
  it("prefers workplace and shows location, skill and role reasons beside the real actions", async () => {
    mocks.local.mockResolvedValue([
      {
        id: "a",
        name: "A",
        locationLevel: 2,
        roleMatch: true,
        skillsMatched: 2,
        availability: "immediate",
        desiredRegion: "Andijon",
        desiredDistrict: "Asaka",
      },
      {
        id: "b",
        name: "B",
        locationLevel: 1,
        roleMatch: false,
        skillsMatched: 0,
        sameCity: true,
      },
    ]);
    render(await matches());
    expect(mocks.area).not.toHaveBeenCalled();
    expect(mocks.local).toHaveBeenCalledWith("job-1", null);
    expect(screen.queryByText("Pick area")).toBeNull();
    expect(screen.getByText(uz.employer.hunt.sameLocality)).toBeVisible();
    expect(screen.getByText(uz.employer.hunt.sameRegion)).toBeVisible();
    expect(screen.queryByText(uz.employer.matchSameCity)).toBeNull();
    expect(screen.getByText(uz.employer.matchRole)).toBeVisible();
    expect(
      screen.getByText(uz.employer.hunt.availability.immediate),
    ).toBeVisible();
    expect(
      screen.getByText(uz.employer.matchSkills.replace("{count}", "2")),
    ).toBeVisible();
    expect(
      screen.getByText(
        uz.employer.hunt.preferred.replace("{area}", "Andijon, Asaka"),
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Invite a to job-1" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Chat a" })).toBeVisible();
  });
  it("lets the employer choose a fallback and sends no coordinates", async () => {
    mocks.vacancy.mockResolvedValue({ ...vacancy, workplace: null });
    render(await matches());
    expect(mocks.local).toHaveBeenCalledWith("job-1", {
      region: "Samarqand",
      district: "Urgut",
    });
    expect(screen.getByText("Samarqand, Urgut")).toBeVisible();
    expect(screen.getByText("Pick area")).toBeVisible();
  });
  it("works when neither workplace nor saved area exists", async () => {
    mocks.vacancy.mockResolvedValue({ ...vacancy, workplace: null });
    mocks.area.mockResolvedValue(null);
    render(await matches());
    expect(mocks.local).toHaveBeenCalledWith("job-1", null);
    expect(screen.getByText(uz.employer.hunt.areaPrompt)).toBeVisible();
    expect(screen.getByText("Pick area")).toBeVisible();
  });
  it("keeps paid shortlist gates separate from the local recommendations", async () => {
    mocks.vacancy.mockResolvedValue({ ...vacancy, workplace: null });
    mocks.shortlist.mockResolvedValue(null);
    render(await matches("verified"));
    expect(mocks.shortlist).toHaveBeenCalledWith("job-1", true);
    expect(mocks.area).not.toHaveBeenCalled();
    expect(mocks.local).not.toHaveBeenCalled();
    expect(screen.getByText(uz.employer.listLocked)).toBeVisible();
  });
});

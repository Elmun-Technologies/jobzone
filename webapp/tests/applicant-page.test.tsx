import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../messages/en.json";

const mocks = vi.hoisted(() => ({
  requireEmployer: vi.fn(),
  getApplicantForJob: vi.fn(),
  getApplicantResume: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not found");
  }),
}));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async (namespace: keyof typeof en) => {
    const value = (key: string) =>
      key
        .split(".")
        .reduce<unknown>(
          (current, part) =>
            (current as Record<string, unknown> | undefined)?.[part],
          en[namespace],
        );
    const translate = (key: string) => {
      const result = value(key);
      if (typeof result !== "string")
        throw new Error(`Missing ${namespace}.${key}`);
      return result;
    };
    translate.has = (key: string) => typeof value(key) === "string";
    return translate;
  },
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth/require-employer", () => ({
  requireEmployer: mocks.requireEmployer,
}));
vi.mock("@/lib/data/employer-applicants", () => ({
  getApplicantForJob: mocks.getApplicantForJob,
}));
vi.mock("@/lib/data/applicant-resume", () => ({
  getApplicantResume: mocks.getApplicantResume,
}));

import ApplicantPage, {
  dynamic,
} from "@/app/[locale]/employer/jobs/[id]/applicants/[appId]/page";

const params = Promise.resolve({
  locale: "en",
  id: "job-id",
  appId: "application-id",
});
const resume = {
  summary: "A careful driver",
  summaryAiGenerated: true,
  languages: { en: "b1_b2" },
  experienceLevel: "1_3",
  desiredPayMin: 2500000,
  desiredPayCurrency: "UZS",
  experiences: [
    {
      title: "Driver",
      companyName: "Company",
      startYear: 2020,
      endYear: null,
      isCurrent: true,
      description: "Delivery",
    },
  ],
  educations: [
    {
      school: "School",
      degree: "Diploma",
      field: "Logistics",
      startYear: 2018,
      endYear: 2020,
      isCurrent: false,
    },
  ],
  certificates: [
    {
      name: "Certificate A",
      issuer: "Issuer",
      issuedYear: 2021,
      expiryYear: null,
      fileUrl: "https://example.com/cert",
    },
  ],
  skills: ["Driving"],
};

afterEach(() => cleanup());
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getApplicantForJob.mockResolvedValue({
    applicantId: "candidate",
    name: "Candidate",
    city: "Tashkent",
  });
  mocks.getApplicantResume.mockResolvedValue(resume);
});

describe("employer applicant page", () => {
  it("requires an employer and shows all resume sections with valid translations", async () => {
    render(await ApplicantPage({ params }));
    expect(dynamic).toBe("force-dynamic");
    expect(mocks.requireEmployer).toHaveBeenCalledWith("en");
    expect(mocks.getApplicantForJob).toHaveBeenCalledWith(
      "job-id",
      "application-id",
    );
    expect(screen.getByText("About")).toBeInTheDocument();
    expect(screen.getByText("Work experience")).toBeInTheDocument();
    expect(screen.getByText("Certificate A")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open certificate" }),
    ).toHaveAttribute("href", "https://example.com/cert");
    expect(screen.getByText("Driving")).toBeInTheDocument();
    expect(screen.getByText("English: Intermediate")).toBeInTheDocument();
    expect(screen.getByText(/2 500 000 UZS/)).toBeInTheDocument();
  });
  it("shows an empty state for an empty resume", async () => {
    mocks.getApplicantResume.mockResolvedValue({
      ...resume,
      summary: "",
      experiences: [],
      educations: [],
      certificates: [],
      skills: [],
      languages: {},
    });
    render(await ApplicantPage({ params }));
    expect(
      screen.getByText(
        "This candidate hasn't filled in a detailed résumé yet.",
      ),
    ).toBeInTheDocument();
  });
  it("returns a not-found page without fetching a resume for an inaccessible application", async () => {
    mocks.getApplicantForJob.mockResolvedValue(null);
    await expect(ApplicantPage({ params })).rejects.toThrow("not found");
    expect(mocks.getApplicantResume).not.toHaveBeenCalled();
  });
});

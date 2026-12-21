import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "../messages/en.json";
import uzMessages from "../messages/uz.json";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getUser: vi.fn(),
  hasSupabase: vi.fn(() => true),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    const err = new Error(`NEXT_REDIRECT:${url}`);
    throw err;
  }),
  routerPush: vi.fn(),
  routerBack: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({
    push: mocks.routerPush,
    back: mocks.routerBack,
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: mocks.from,
    rpc: mocks.rpc,
    auth: { getUser: mocks.getUser },
    storage: {
      from: () => ({
        createSignedUrl: async () => ({
          data: { signedUrl: "https://cdn.example/cert.pdf" },
        }),
      }),
    },
  }),
}));

vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: mocks.hasSupabase,
}));

vi.mock("@/lib/actions/ai-resume", () => ({
  generateResumeSummary: vi.fn(async () => ({
    ok: true,
    source: "template" as const,
    summary: "Generated summary template",
  })),
}));

import { saveAvatarUrl, updateProfile } from "@/lib/actions/profile";
import { generateResumeSummary } from "@/lib/actions/ai-resume";
import { saveResume } from "@/lib/actions/resume";
import { getApplicantResume } from "@/lib/data/applicant-resume";
import { getMyProfileDetails } from "@/lib/data/profile";
import { EMPTY_RESUME, getMyResume } from "@/lib/data/resume";
import { ResumeWizard, reviveDraft } from "@/components/resume/resume-wizard";

function mockQuery(data: unknown = null, error: unknown = null) {
  const result = { data, error };
  const q = {
    select: vi.fn(),
    update: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    maybeSingle: vi.fn(async () => result),
    then: (
      resolve: (v: typeof result) => unknown,
      reject: (e: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  q.select.mockReturnValue(q);
  q.update.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  q.order.mockReturnValue(q);
  return q;
}

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  mocks.hasSupabase.mockReturnValue(true);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://proj.supabase.co";
});

describe("getMyResume & getApplicantResume", () => {
  it("loads expected salary, currency, headline fallback, current flags, and ISO dates without timezone shift", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mocks.from.mockImplementation((table: string) => {
      if (table === "profiles") {
        return mockQuery({
          full_name: "Aziza Tursunova",
          headline: "Buxgalter",
          phone: "+998901234567",
          languages: { uz: "native", ru: "c1_c2" },
          summary: "Tajribali buxgalter",
          summary_ai_generated: false,
          desired_positions: null,
          desired_region: "Toshkent shahri",
          desired_district: null,
          city: "Toshkent shahri",
          experience_level: "3_5",
          desired_pay_min: 1200,
          desired_pay_currency: "USD",
        });
      }
      if (table === "educations") {
        return mockQuery([
          {
            id: "edu-1",
            school: "TDIU",
            degree: "Master",
            field: "Finance",
            start_date: "2020-01-01",
            end_date: null,
            is_current: true,
          },
        ]);
      }
      if (table === "experiences") {
        return mockQuery([
          {
            id: "exp-1",
            title: "Chief Accountant",
            company_name: "Artel",
            description: "Tax & IFRS",
            start_date: "2021-01-01",
            end_date: "2024-01-01",
            is_current: false,
          },
        ]);
      }
      if (table === "certifications") {
        return mockQuery([
          {
            id: "cert-1",
            name: "ACCA DipIFR",
            issuer: "ACCA",
            issued_date: "2023-01-01",
            expiry_date: "2029-01-01",
          },
        ]);
      }
      return mockQuery(null);
    });

    const draft = await getMyResume();
    expect(draft).toMatchObject({
      positions: ["Buxgalter"],
      fullName: "Aziza Tursunova",
      region: "Toshkent shahri",
      city: null,
      experienceLevel: "3_5",
      expectedSalary: "1200",
      currency: "USD",
      resumeExists: true,
    });
    expect(draft.educations[0]).toMatchObject({
      id: "edu-1",
      startYear: 2020,
      current: true,
    });
    expect(draft.experiences[0]).toMatchObject({
      id: "exp-1",
      startYear: 2021,
      startMonth: 1,
      endYear: 2024,
      endMonth: 1,
    });
    expect(draft.certificates[0]).toMatchObject({
      id: "cert-1",
      issuedYear: 2023,
      expiryYear: 2029,
    });
  });

  it("throws instead of returning EMPTY_RESUME when a sub-table query fails", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mocks.from.mockImplementation((table: string) => {
      if (table === "educations") {
        return mockQuery(null, { code: "42703", message: "column missing" });
      }
      return mockQuery(table === "profiles" ? {} : []);
    });

    await expect(getMyResume()).rejects.toThrow("Resume unavailable");
  });

  it("parses ISO dates in getApplicantResume without timezone shift", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        summary: "Ready",
        summary_ai_generated: false,
        languages: { uz: "native" },
        experience_level: "1_3",
        desired_pay_min: 5000000,
        desired_pay_currency: "UZS",
        experiences: [
          {
            title: "Driver",
            company_name: "Yandex",
            start_date: "2024-01-01",
            end_date: null,
            is_current: true,
            description: "",
          },
        ],
        educations: [],
        certificates: [
          {
            name: "BC Licence",
            issuer: "YHXB",
            issued_date: "2020-01-01",
            expiry_date: "2030-01-01",
            file_path: "u1/lic.pdf",
          },
        ],
        skills: ["Driving"],
      },
      error: null,
    });

    const res = await getApplicantResume("app-1");
    expect(res.experiences[0].startYear).toBe(2024);
    expect(res.certificates[0].issuedYear).toBe(2020);
    expect(res.certificates[0].expiryYear).toBe(2030);
    expect(res.certificates[0].fileUrl).toBe("https://cdn.example/cert.pdf");
  });
});

describe("profile data & actions hardening", () => {
  it("throws from getMyProfileDetails on query error instead of blanking profile", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mocks.from.mockReturnValue(mockQuery(null, { message: "db down" }));

    await expect(getMyProfileDetails()).rejects.toThrow("Profile unavailable");
  });

  it("prevents open redirect via crafted locale in updateProfile", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mocks.from.mockReturnValue(mockQuery({}, null));

    const fd = new FormData();
    fd.set("locale", "//evil.example");
    fd.set("fullName", "Safe Name");

    await expect(updateProfile({}, fd)).rejects.toThrow(
      "NEXT_REDIRECT:/uz/account",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/uz/account");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/uz/account/profile");
  });

  it("enforces caller-scoped avatars/<uid>/ prefix in saveAvatarUrl", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mocks.from.mockReturnValue(mockQuery({}, null));

    const crossUser = await saveAvatarUrl(
      "https://proj.supabase.co/storage/v1/object/public/avatars/other-user/pic.jpg",
    );
    expect(crossUser).toEqual({ ok: false });

    const traversal = await saveAvatarUrl(
      "https://proj.supabase.co/storage/v1/object/public/avatars/user-1/../other/pic.jpg",
    );
    expect(traversal).toEqual({ ok: false });

    const own = await saveAvatarUrl(
      "https://proj.supabase.co/storage/v1/object/public/avatars/user-1/resume-1.jpg",
    );
    expect(own).toEqual({ ok: true });
  });
});

describe("saveResume & ResumeWizard", () => {
  it("asks before sending and previews a draft without overwriting the existing text", async () => {
    const t = enMessages.resume;
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ResumeWizard initial={{ ...EMPTY_RESUME, positions: ["Driver"], city: "Tashkent", summary: "My own text" }} />
      </NextIntlClientProvider>,
    );
    const button = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(button(t.aiWrite));
    expect(screen.getByText(t.aiPrivacyNotice)).toBeTruthy();
    expect(generateResumeSummary).not.toHaveBeenCalled();
    fireEvent.click(button(t.aiPrivacySend));
    await screen.findByText(t.aiPrivacyReview);
    expect(generateResumeSummary).toHaveBeenCalledWith({
      aiConsent: true, includeNotes: false, experienceLevel: null, locale: "en", position: "Driver",
    });
    expect(screen.getByDisplayValue("My own text")).toBeTruthy();
    fireEvent.click(button(t.aiPrivacyClose));
    fireEvent.click(button(t.aiWrite));
    fireEvent.click(screen.getByLabelText(t.aiPrivacyIncludeNotes));
    fireEvent.click(button(t.aiPrivacySend));
    await screen.findByText(t.aiPrivacyReview);
    expect(generateResumeSummary).toHaveBeenLastCalledWith(expect.objectContaining({
      includeNotes: true, notes: "My own text",
    }));
    fireEvent.click(button(t.aiPrivacyUse));
    expect(screen.getByDisplayValue("Generated summary template")).toBeTruthy();
  });

  it("reviveDraft preserves sub-table IDs and strips legacy invalid experienceLevel values", () => {
    const revived = reviveDraft({
      positions: ["Sotuvchi"],
      fullName: "Ali Valiyev",
      experienceLevel: "entry", // legacy invalid check-constraint value
      educations: [{ id: "edu-9", institution: "College", current: true }],
      experiences: [{ id: "exp-9", title: "Seller", current: false }],
      certificates: [
        {
          id: "cert-9",
          name: "HACCP",
          organization: "SES",
          issueDate: "2023-05-01T00:00:00.000Z",
        },
      ],
    });
    expect(revived.experienceLevel).toBe("");
    expect(revived.educations[0].id).toBe("edu-9");
    expect(revived.experiences[0].id).toBe("exp-9");
    expect(revived.certificates[0]).toMatchObject({
      id: "cert-9",
      issuedYear: 2023,
    });
  });

  it("completes all 4 wizard steps with real translations and surfaces conflict instead of navigating to ?saved=1", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mocks.rpc.mockResolvedValueOnce({
      data: { conflict: true },
      error: null,
    });

    render(
      <NextIntlClientProvider
        locale="en"
        messages={{ resume: enMessages.resume, common: enMessages.common }}
      >
        <ResumeWizard initial={EMPTY_RESUME} />
      </NextIntlClientProvider>,
    );

    // Step 0: personal details + desired position
    const textInputs = screen.getAllByRole("textbox");
    fireEvent.change(textInputs[0], { target: { value: "Sardor Rahimov" } });
    fireEvent.change(
      screen.getByPlaceholderText(enMessages.resume.positionHint),
      { target: { value: "Sotuvchi" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: enMessages.resume.next }),
    );

    // Step 1: DB-valid experience level + expected salary
    fireEvent.click(
      screen.getByRole("button", { name: enMessages.resume.exp["1_3"] }),
    );
    fireEvent.change(
      screen.getByPlaceholderText(enMessages.resume.salaryHint),
      { target: { value: "7000000" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: enMessages.resume.next }),
    );

    // Step 2: education / certificates / languages render cleanly with real uz/en keys
    expect(screen.getByText(enMessages.resume.certificates)).toBeTruthy();
    expect(screen.getByText(enMessages.resume.languages)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: enMessages.resume.next }),
    );

    // Step 3: phone + conflict handling
    const phoneInput = screen.getByRole("textbox");
    fireEvent.change(phoneInput, { target: { value: "901234567" } });

    fireEvent.click(
      screen.getByRole("button", { name: enMessages.resume.finish }),
    );

    await waitFor(() => {
      expect(screen.getByText(enMessages.resume.errConflict)).toBeTruthy();
    });
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledWith(
      "save_my_resume",
      expect.objectContaining({
        p_payload: expect.objectContaining({
          expect_fresh: true,
          positions: ["Sotuvchi"],
          full_name: "Sardor Rahimov",
          experience_level: "1_3",
          desired_pay_min: 7000000,
          phone: "+998901234567",
        }),
      }),
    );

    // Verify Uzbek bundle also renders cleanly without missing message errors
    cleanup();
    render(
      <NextIntlClientProvider
        locale="uz"
        messages={{ resume: uzMessages.resume, common: uzMessages.common }}
      >
        <ResumeWizard initial={{ ...EMPTY_RESUME, resumeExists: true }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(uzMessages.resume.title)).toBeTruthy();
  });

  it("saveResume returns { ok: true } and revalidates localized paths when RPC succeeds", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mocks.rpc.mockResolvedValueOnce({
      data: { ok: true },
      error: null,
    });

    const res = await saveResume({
      ...EMPTY_RESUME,
      resumeExists: true,
      positions: ["Haydovchi"],
      fullName: "Otabek",
      experienceLevel: "5_plus",
      phone: "+998901112233",
    });
    expect(res).toEqual({ ok: true });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/uz/account");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/ru/resumes/new");
  });
});

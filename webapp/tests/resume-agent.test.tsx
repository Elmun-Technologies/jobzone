import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../messages/en.json";

const mocks = vi.hoisted(() => ({ push: vi.fn(), invoke: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, back: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ functions: { invoke: mocks.invoke } }),
}));
vi.mock("@/lib/actions/ai-resume", () => ({ generateResumeSummary: vi.fn() }));
vi.mock("@/lib/actions/resume", () => ({ saveResume: vi.fn() }));

import { ResumeStudio } from "@/components/resume/resume-studio";
import { EMPTY_RESUME, type ExperienceEntry } from "@/lib/data/resume-draft";
import {
  fromAgentReply,
  resumeStart,
  resumeTips,
  toAgentDraft,
  workedMonths,
} from "@/lib/resume-agent";

const job = (over: Partial<ExperienceEntry>): ExperienceEntry => ({
  title: "Seller",
  companyName: "",
  description: "",
  startYear: null,
  startMonth: null,
  endYear: null,
  endMonth: null,
  current: false,
  ...over,
});
const a = en.resume.agent;

describe("the agent's answer in the draft", () => {
  it("keeps ids and never sends or loses name, phone and place", () => {
    const draft = {
      ...EMPTY_RESUME,
      fullName: "Ali Valiyev",
      phone: "+998901234567",
      region: "Andijon",
      currency: "USD",
      expectedSalary: "500",
      experiences: [job({ title: " " }), job({ id: "e1" })],
      certificates: [
        {
          id: "c1",
          name: "B",
          organization: "",
          issuedYear: null,
          expiryYear: 2030,
        },
      ],
    };
    const sent = toAgentDraft(draft);
    expect(JSON.stringify(sent)).not.toMatch(/Ali|9012|Andijon|500/);
    expect(sent.experiences).toHaveLength(1);

    const reply = fromAgentReply(draft, {
      available: true,
      fullName: "Someone Else",
      question: "Next?",
      options: ["1", 2, "3"],
      draft: {
        ...sent,
        summary: "I sell.",
        skills: ["1C"],
        expectedSalary: 5_000_000,
        experiences: [
          job({ title: "Senior seller" }),
          job({ title: "Driver" }),
        ],
        certificates: [{ name: "B", organization: "DAN", issuedYear: 2020 }],
      },
    })!;
    expect(reply.draft).toMatchObject({
      fullName: "Ali Valiyev",
      phone: "+998901234567",
      region: "Andijon",
      expectedSalary: "500",
      summaryAiGenerated: true,
      skills: ["1C"],
    });
    expect(reply.draft.experiences.map((e) => [e.id, e.title])).toEqual([
      ["e1", "Senior seller"],
      [undefined, "Driver"],
    ]);
    expect(reply.draft.certificates[0]).toMatchObject({
      id: "c1",
      expiryYear: 2030,
    });
    expect(reply.options).toEqual(["1", "3"]);
    expect(fromAgentReply(draft, { available: false })).toBeNull();
    expect(fromAgentReply(draft, {})).toBeNull();
  });

  it("counts overlapping work once", () => {
    const now = new Date(2026, 11, 15);
    expect(workedMonths([], now)).toBeNull();
    expect(workedMonths([job({ startYear: 2020 })], now)).toBeNull();
    expect(
      workedMonths(
        [
          job({ startYear: 2020, startMonth: 1, endYear: 2021, endMonth: 12 }),
          job({ startYear: 2021, startMonth: 7, endYear: 2022, endMonth: 6 }),
        ],
        now,
      ),
    ).toBe(30);
    expect(workedMonths([job({ startYear: 2020, endYear: 2022 })], now)).toBe(
      24,
    );
    expect(
      workedMonths(
        [job({ startYear: 2026, startMonth: 1, current: true })],
        now,
      ),
    ).toBe(12);
  });

  it("tips only what is missing", () => {
    expect(resumeTips(EMPTY_RESUME)).toContain("work");
    expect(
      resumeTips({ ...EMPTY_RESUME, experienceLevel: "none" }),
    ).not.toContain("work");
    // Unknown skills are not missing skills.
    expect(resumeTips(EMPTY_RESUME)).not.toContain("skills");
    expect(resumeTips({ ...EMPTY_RESUME, skills: ["1C"] })).toContain("skills");
  });
});

describe("starting a résumé", () => {
  const show = (props: Partial<Parameters<typeof ResumeStudio>[0]> = {}) =>
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ResumeStudio initial={EMPTY_RESUME} start={null} signedIn {...props} />
      </NextIntlClientProvider>,
    );
  const click = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const starts = (text: string) =>
    new RegExp("^" + text.replace(/[.?]/g, "\\$&"));
  const reply = (over = {}) => ({
    data: {
      available: true,
      question: "Where did you work?",
      options: [],
      done: false,
      draft: {
        ...toAgentDraft(EMPTY_RESUME),
        positions: ["Driver"],
        expectedSalary: null,
      },
      ...over,
    },
    error: null,
  });

  beforeEach(() => {
    sessionStorage.clear();
    mocks.push.mockReset();
    mocks.invoke.mockReset();
  });
  afterEach(cleanup);

  it("asks a guest to sign in for AI only, and comes back to the choice", () => {
    show({ signedIn: false, next: "/en/jobs/1" });
    click(starts(a.file));
    const url = new URL(mocks.push.mock.calls[0]![0], "https://x");
    expect(url.pathname).toBe("/en/sign-in");
    expect(url.searchParams.get("next")).toBe(
      "/en/resumes/new?start=file&next=%2Fen%2Fjobs%2F1",
    );
    click(starts(a.form));
    expect(screen.getByText(en.resume.position)).toBeTruthy();
    expect(resumeStart("form")).toBeNull();
  });

  it("sends nothing before consent, then builds the résumé answer by answer", async () => {
    show({ start: "chat" });
    expect(screen.getByText(a.consent)).toBeTruthy();
    click(a.agree);
    expect(screen.getByText(a.first)).toBeTruthy();
    expect(mocks.invoke).not.toHaveBeenCalled();

    mocks.invoke.mockResolvedValueOnce(reply());
    fireEvent.change(screen.getByLabelText(a.answer), {
      target: { value: "Driver" },
    });
    click(a.send);
    await screen.findByText("Where did you work?");
    const [name, { body }] = mocks.invoke.mock.calls[0]!;
    expect(name).toBe("resume-agent");
    expect(body).toMatchObject({
      aiConsent: true,
      locale: "en",
      messages: [
        { role: "agent", text: a.first },
        { role: "person", text: "Driver" },
      ],
    });

    mocks.invoke.mockResolvedValueOnce(reply({ done: true, question: "" }));
    click(a.skip);
    await screen.findByText(a.ready);
    click(a.toForm);
    expect(screen.getByDisplayValue("Driver")).toBeTruthy();
    expect(sessionStorage.getItem("jz_resume_agent")).toBeNull();
  });

  it("keeps the answer when the model fails, and offers the form", async () => {
    show({ start: "chat" });
    click(a.agree);
    mocks.invoke.mockResolvedValueOnce({ data: null, error: new Error("500") });
    fireEvent.change(screen.getByLabelText(a.answer), {
      target: { value: "Cook" },
    });
    click(a.send);
    await screen.findByText(a.err.failed);
    expect(screen.getByText("Cook")).toBeTruthy();
    mocks.invoke.mockResolvedValueOnce(reply());
    click(a.retry);
    await screen.findByText("Where did you work?");
    expect(mocks.invoke.mock.calls[1]![1].body.messages).toHaveLength(2);

    // The talk survives a reload of the tab.
    cleanup();
    show({ start: "chat" });
    await waitFor(() => expect(screen.getByText("Cook")).toBeTruthy());

    mocks.invoke.mockResolvedValueOnce({
      data: { available: false, reason: "limit" },
      error: null,
    });
    click(a.skip);
    await screen.findByText(a.err.limit);
    click(a.openForm);
    expect(screen.getByDisplayValue("Driver")).toBeTruthy();
  });

  it("reads an uploaded PDF and refuses a Word file", async () => {
    show({ start: "file" });
    const input = screen.getByLabelText(a.agreeFile, { selector: "input" });
    await act(async () => {
      fireEvent.change(input, {
        target: {
          files: [new File(["x"], "cv.docx", { type: "application/msword" })],
        },
      });
    });
    expect(screen.getByText(a.err.unsupported_type)).toBeTruthy();
    expect(mocks.invoke).not.toHaveBeenCalled();

    mocks.invoke.mockResolvedValueOnce(
      reply({ done: true, question: "", fullName: "Ali V" }),
    );
    await act(async () => {
      fireEvent.change(input, {
        target: {
          files: [new File(["%PDF-1"], "cv.pdf", { type: "application/pdf" })],
        },
      });
    });
    await screen.findByText(a.check);
    expect(mocks.invoke.mock.calls[0]![1].body).toMatchObject({
      mimeType: "application/pdf",
      fileBase64: btoa("%PDF-1"),
    });
    click(a.toForm);
    expect(screen.getByDisplayValue("Ali V")).toBeTruthy();
  });
});

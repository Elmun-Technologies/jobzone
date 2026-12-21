import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getUser: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: mocks.from,
    auth: { getUser: mocks.getUser },
  }),
}));
import { applyToJob, quickApply } from "@/lib/actions/apply";
function query(data: unknown, error: unknown = null) {
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
    insert: vi.fn().mockResolvedValue({ error }),
  };
  q.select.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  return q;
}
function form() {
  const data = new FormData();
  data.set("jobId", "job");
  data.set("locale", "uz");
  return data;
}
const listing = {
  require_cover_letter: true,
  screening_questions: [
    { id: "q1", required: true, type: "yesno" },
    { id: "q2", required: true, type: "multiple_choice", options: ["A", "B"] },
  ],
};
beforeEach(() => {
  mocks.from.mockReset();
  mocks.getUser
    .mockReset()
    .mockResolvedValue({ data: { user: { id: "user" } } });
  mocks.redirect.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("full application", () => {
  it("returns signedOut before reading the vacancy", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(applyToJob({}, form())).resolves.toEqual({ signedOut: true });
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("requires the current cover letter and screening answers", async () => {
    mocks.from.mockReturnValue(query(listing));
    const fd = form();
    await expect(applyToJob({}, fd)).resolves.toEqual({
      error: "requirements",
    });
    fd.set("coverLetter", "A letter");
    fd.set("answer:q1", "maybe");
    fd.set("answer:q2", "A");
    await expect(applyToJob({}, fd)).resolves.toEqual({
      error: "requirements",
    });
    fd.set("answer:q1", "yes");
    fd.set("answer:q2", "other");
    await expect(applyToJob({}, fd)).resolves.toEqual({
      error: "requirements",
    });
    expect(mocks.from).toHaveBeenCalledTimes(3);
  });
  it.each([null, "a".repeat(32), "invalid&extra=1"])(
    "redirects after inserting with a validated confirmation id (%s)",
    async (id) => {
      const find = query(listing);
      const insert = query(null);
      mocks.from.mockReturnValueOnce(find).mockReturnValueOnce(insert);
      const fd = form();
      if (id) fd.set("confirmationId", id);
      fd.set("coverLetter", "  Letter  ");
      fd.set("answer:q1", "yes");
      fd.set("answer:q2", "A");
      await expect(applyToJob({}, fd)).rejects.toThrow(
        "REDIRECT:/uz/account/applications?applied=1",
      );
      expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(
        "/uz/account/applications?applied=1" +
          (id === "a".repeat(32) ? `&confirmation=${id}` : ""),
      );
      expect(find.eq).toHaveBeenCalledWith("status", "open");
      expect(insert.insert).toHaveBeenCalledWith({
        job_id: "job",
        applicant_id: "user",
        cover_letter: "Letter",
        answers: { q1: "yes", q2: "A" },
      });
    },
  );
  it.each([
    ["application_requirements_changed", "requirements"],
    ["application_job_unavailable", "closed"],
    ["early_access_required", "earlyAccess"],
  ])(
    "reports a concurrent database rejection: %s",
    async (message, expected) => {
      mocks.from
        .mockReturnValueOnce(
          query({ screening_questions: [], require_cover_letter: false }),
        )
        .mockReturnValueOnce(query(null, { code: "P0001", message }));
      await expect(applyToJob({}, form())).resolves.toEqual({
        error: expected,
      });
    },
  );
  it("separates closed, duplicate and service errors", async () => {
    mocks.from.mockReturnValueOnce(query(null));
    await expect(applyToJob({}, form())).resolves.toEqual({ error: "closed" });
    mocks.from.mockReturnValueOnce(query(null, { message: "offline" }));
    await expect(applyToJob({}, form())).resolves.toEqual({ error: "unknown" });
    mocks.from
      .mockReturnValueOnce(
        query({ screening_questions: [], require_cover_letter: false }),
      )
      .mockReturnValueOnce(query(null, { code: "23505" }));
    await expect(applyToJob({}, form())).resolves.toEqual({
      error: "duplicate",
    });
  });
});

describe("quick application", () => {
  it("requires the full form when a cover letter is required", async () => {
    mocks.from
      .mockReturnValueOnce(query({ full_name: "Applicant" }))
      .mockReturnValueOnce(query(listing));
    await expect(quickApply("job")).resolves.toEqual({ needsForm: true });
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });
  it("returns an error, not a resume prompt, when the profile query fails", async () => {
    mocks.from.mockReturnValueOnce(query(null, { message: "offline" }));
    await expect(quickApply("job")).resolves.toEqual({ error: true });
  });
  it("refuses a closed vacancy", async () => {
    mocks.from
      .mockReturnValueOnce(query({ full_name: "Applicant" }))
      .mockReturnValueOnce(query(null));
    await expect(quickApply("job")).resolves.toEqual({ error: true });
  });
  it("routes to the form if requirements change before insertion", async () => {
    mocks.from
      .mockReturnValueOnce(query({ full_name: "Applicant" }))
      .mockReturnValueOnce(
        query({ screening_questions: [], require_cover_letter: false }),
      )
      .mockReturnValueOnce(
        query(null, {
          code: "P0001",
          message: "application_requirements_changed",
        }),
      );
    await expect(quickApply("job")).resolves.toEqual({ needsForm: true });
  });
  it("reports the subscribers-only window of a premium vacancy", async () => {
    mocks.from
      .mockReturnValueOnce(query({ full_name: "Applicant" }))
      .mockReturnValueOnce(
        query({ screening_questions: [], require_cover_letter: false }),
      )
      .mockReturnValueOnce(
        query(null, { code: "P0001", message: "early_access_required" }),
      );
    await expect(quickApply("job")).resolves.toEqual({ earlyAccess: true });
  });
  it("submits an eligible application", async () => {
    const insert = query(null);
    mocks.from
      .mockReturnValueOnce(query({ full_name: "Applicant" }))
      .mockReturnValueOnce(
        query({ screening_questions: [], require_cover_letter: false }),
      )
      .mockReturnValueOnce(insert);
    await expect(quickApply("job")).resolves.toEqual({ ok: true });
    expect(insert.insert).toHaveBeenCalledOnce();
  });
});

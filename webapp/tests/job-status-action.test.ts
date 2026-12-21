import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  hasSupabase: vi.fn(() => true),
  from: vi.fn(),
  getUser: vi.fn(),
  stats: vi.fn(),
  paymentRequired: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  redirect: vi.fn((path: string): never => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: mocks.hasSupabase }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  revalidateTag: mocks.revalidateTag,
}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/data/employer", () => ({ getEmployerStats: mocks.stats }));
vi.mock("@/lib/data/settings", () => ({
  isListingPaymentRequired: mocks.paymentRequired,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: mocks.from,
    auth: { getUser: mocks.getUser },
  }),
}));

import { createJob, updateJobStatus } from "@/lib/actions/employer";

function query(data: unknown, error: unknown = null) {
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    update: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
  };
  q.select.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  q.update.mockReturnValue(q);
  return q;
}
function form(action = "close") {
  const fd = new FormData();
  fd.set("locale", "uz");
  fd.set("jobId", "job-1");
  fd.set("action", action);
  return fd;
}
function readJob(status: string) {
  mocks.from.mockReturnValueOnce(query({ status, company_id: "company-1" }));
  mocks.from.mockReturnValueOnce(query({ id: "company-1" }));
}
beforeEach(() => {
  vi.clearAllMocks();
  // Most cases below exercise the paid-listing path (switch on); the free
  // default (0100) has its own cases.
  mocks.paymentRequired.mockResolvedValue(true);
  mocks.getUser.mockResolvedValue({
    data: { user: { id: "owner" } },
    error: null,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("job status changes", () => {
  it("returns a recoverable error without attempting an unconfigured client", async () => {
    mocks.hasSupabase.mockReturnValueOnce(false);
    const draft = new FormData();
    draft.set("title", "Retail assistant");
    await expect(createJob({}, draft)).resolves.toEqual({
      error: "unconfigured",
    });
    expect(mocks.getUser).not.toHaveBeenCalled();
  });
  it("checks the old state and redirects after a successful update", async () => {
    readJob("open");
    const update = query({ id: "job-1" });
    mocks.from.mockReturnValueOnce(update);
    await expect(updateJobStatus({}, form())).rejects.toThrow(
      "REDIRECT:/uz/employer/jobs",
    );
    expect(update.update).toHaveBeenCalledWith({ status: "closed" });
    expect(update.eq).toHaveBeenCalledWith("status", "open");
    expect(mocks.revalidateTag).toHaveBeenCalledWith("jobs", "max");
  });
  it("reports write errors without claiming success or invalidating the cache", async () => {
    readJob("open");
    mocks.from.mockReturnValueOnce(query(null, { message: "denied" }));
    await expect(updateJobStatus({}, form())).resolves.toEqual({ error: true });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it("reports a stale or denied zero-row update", async () => {
    readJob("open");
    mocks.from.mockReturnValueOnce(query(null));
    await expect(updateJobStatus({}, form())).resolves.toEqual({ error: true });
  });
  it("sends a paid draft to checkout without publishing it", async () => {
    readJob("draft");
    mocks.stats.mockResolvedValue({ hasPublishedBefore: true });
    await expect(updateJobStatus({}, form("publish"))).rejects.toThrow(
      "REDIRECT:/uz/employer/jobs/job-1/pay",
    );
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });
  it("does not publish when checking history fails", async () => {
    readJob("draft");
    mocks.stats.mockRejectedValue(new Error("offline"));
    await expect(updateJobStatus({}, form("publish"))).resolves.toEqual({
      error: true,
    });
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });
  it("rejects missing, unauthorized and invalid transitions", async () => {
    await expect(updateJobStatus({}, new FormData())).resolves.toEqual({
      error: true,
    });
    readJob("open");
    await expect(updateJobStatus({}, form("reopen"))).resolves.toEqual({
      error: true,
    });
    mocks.from
      .mockReturnValueOnce(query({ status: "open", company_id: "company-1" }))
      .mockReturnValueOnce(query(null));
    await expect(updateJobStatus({}, form())).resolves.toEqual({ error: true });
  });
  it.each([
    [
      "open",
      false,
      "/uz/employer/jobs?posted=open&confirmation=" + "d".repeat(32),
    ],
    ["draft", false, "/uz/employer/jobs?posted=draft"],
    ["open", true, "/uz/employer/jobs/job-1/pay"],
  ] as const)(
    "confirms only a published new job (%s, charged %s)",
    async (status, charged, path) => {
      mocks.paymentRequired.mockResolvedValue(charged);
      mocks.stats.mockResolvedValue({ hasPublishedBefore: true });
      const insert = {
        insert: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        single: vi
          .fn()
          .mockResolvedValue({ data: { id: "job-1" }, error: null }),
      };
      mocks.from
        .mockReturnValueOnce(query({ id: "company-1" }))
        .mockReturnValueOnce(insert);
      const fd = new FormData();
      fd.set("title", "Driver");
      fd.set("companyId", "company-1");
      fd.set("status", status);
      fd.set("confirmationId", "d".repeat(32));
      await expect(createJob({}, fd)).rejects.toThrow(`REDIRECT:${path}`);
      expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(path);
    },
  );
  it("does not insert a new job if publication history cannot be checked", async () => {
    mocks.from.mockReturnValueOnce(query({ id: "company-1" }));
    mocks.stats.mockRejectedValue(new Error("offline"));
    const fd = new FormData();
    fd.set("title", "Driver");
    fd.set("companyId", "company-1");
    fd.set("status", "open");
    await expect(createJob({}, fd)).resolves.toEqual({ error: "unknown" });
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });
  it("publishes a 2nd+ draft directly while posting is free", async () => {
    mocks.paymentRequired.mockResolvedValue(false);
    readJob("draft");
    const update = query({ id: "job-1" });
    mocks.from.mockReturnValueOnce(update);
    await expect(updateJobStatus({}, form("publish"))).rejects.toThrow(
      "REDIRECT:/uz/employer/jobs",
    );
    expect(update.update).toHaveBeenCalledWith({ status: "open" });
    expect(mocks.stats).not.toHaveBeenCalled();
  });
  it("does not consult publication history for a new post while posting is free", async () => {
    mocks.paymentRequired.mockResolvedValue(false);
    mocks.from.mockReturnValueOnce(query({ id: "company-1" }));
    mocks.from.mockReturnValueOnce(query(null, { message: "stop here" }));
    const fd = new FormData();
    fd.set("title", "Driver");
    fd.set("companyId", "company-1");
    fd.set("status", "open");
    await createJob({}, fd).catch(() => undefined);
    expect(mocks.stats).not.toHaveBeenCalled();
  });
});

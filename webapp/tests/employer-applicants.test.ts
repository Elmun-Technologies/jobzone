import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { from, rpc, hasSupabase } = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  hasSupabase: vi.fn(() => true),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from, rpc }),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase }));
import {
  getCompanyCandidates,
  getJobApplicants,
  getJobTitleAndCompany,
  getRecommendedCandidates,
} from "@/lib/data/employer-applicants";

type Result = { data: unknown; error: unknown };
function query(result: Result) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.in.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  return chain;
}
const failure = { data: null, error: { message: "database unavailable" } };
const empty = { data: [], error: null };
const job = { id: "job-1", title: "Driver" };
const applicant = {
  id: "app-1",
  job_id: "job-1",
  applicant_id: "user-1",
  current_status: "submitted",
};
const profile = { id: "user-1", full_name: "Nomzod", headline: "Driver" };

beforeEach(() => {
  from.mockReset();
  rpc.mockReset();
  hasSupabase.mockReturnValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("employer candidate reads", () => {
  it("preserves a genuinely empty company candidate list", async () => {
    from.mockReturnValueOnce(query(empty));
    await expect(getCompanyCandidates("company")).resolves.toEqual([]);
    expect(from).toHaveBeenCalledTimes(1);
  });
  it("returns candidates with their job and profile", async () => {
    from
      .mockReturnValueOnce(query({ data: [job], error: null }))
      .mockReturnValueOnce(query({ data: [applicant], error: null }))
      .mockReturnValueOnce(query({ data: [profile], error: null }));
    await expect(getCompanyCandidates("company")).resolves.toMatchObject([
      {
        applicationId: "app-1",
        jobId: "job-1",
        jobTitle: "Driver",
        name: "Nomzod",
      },
    ]);
  });
  it("surfaces job, application and profile failures instead of claiming no candidates", async () => {
    from.mockReturnValueOnce(query(failure));
    await expect(getCompanyCandidates("company")).rejects.toThrow(
      "Company candidates unavailable",
    );
    from
      .mockReturnValueOnce(query({ data: [job], error: null }))
      .mockReturnValueOnce(query(failure));
    await expect(getCompanyCandidates("company")).rejects.toThrow(
      "Company candidates unavailable",
    );
    from
      .mockReturnValueOnce(query({ data: [job], error: null }))
      .mockReturnValueOnce(query({ data: [applicant], error: null }))
      .mockReturnValueOnce(query(failure));
    await expect(getCompanyCandidates("company")).rejects.toThrow(
      "Company candidates unavailable",
    );
  });
  it("keeps empty applicants distinct from failed applications or profiles", async () => {
    from.mockReturnValueOnce(query(empty));
    await expect(getJobApplicants("job-1")).resolves.toEqual([]);
    from.mockReturnValueOnce(query(failure));
    await expect(getJobApplicants("job-1")).rejects.toThrow(
      "Job applicants unavailable",
    );
    from
      .mockReturnValueOnce(query({ data: [applicant], error: null }))
      .mockReturnValueOnce(query(failure));
    await expect(getJobApplicants("job-1")).rejects.toThrow(
      "Job applicants unavailable",
    );
  });
  it("returns candidate profiles when all reads succeed", async () => {
    from
      .mockReturnValueOnce(query({ data: [applicant], error: null }))
      .mockReturnValueOnce(query({ data: [profile], error: null }));
    await expect(getJobApplicants("job-1")).resolves.toMatchObject([
      { applicationId: "app-1", name: "Nomzod" },
    ]);
  });
  it("distinguishes a missing job from a failed job lookup", async () => {
    from.mockReturnValueOnce(query({ data: null, error: null }));
    await expect(getJobTitleAndCompany("job-1")).resolves.toBeNull();
    from.mockReturnValueOnce(query(failure));
    await expect(getJobTitleAndCompany("job-1")).rejects.toThrow(
      "Job details unavailable",
    );
  });
  it("distinguishes empty recommendations from an RPC failure", async () => {
    rpc.mockResolvedValueOnce(empty).mockResolvedValueOnce(failure);
    await expect(getRecommendedCandidates("job-1")).resolves.toEqual([]);
    await expect(getRecommendedCandidates("job-1")).rejects.toThrow(
      "Recommended candidates unavailable",
    );
  });
});

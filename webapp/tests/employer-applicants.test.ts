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
  getCandidateHub,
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
  it("uses one company query for open hunting options and historical applications", async () => {
    const jobs = query({
      data: [
        { ...job, status: "closed" },
        {
          ...job,
          id: "expired",
          status: "open",
          expires_at: "2000-01-01T00:00:00Z",
        },
        {
          ...job,
          id: "blocked",
          status: "open",
          blocked_at: "2025-05-01T00:00:00Z",
        },
        { ...job, id: "draft", status: "draft" },
        {
          ...job,
          id: "active",
          status: "open",
          region: " Samarqand ",
          district: "Urgut",
        },
        { ...job, id: "legacy", status: "open", city: "Nukus" },
      ],
      error: null,
    });
    from
      .mockReturnValueOnce(jobs)
      .mockReturnValueOnce(query({ data: [applicant], error: null }))
      .mockReturnValueOnce(query({ data: [profile], error: null }));
    const hub = await getCandidateHub("company");
    expect(jobs.eq).toHaveBeenCalledWith("company_id", "company");
    expect(from).toHaveBeenCalledTimes(3);
    expect(hub.vacancies).toEqual([
      { id: "active", title: "Driver", workplace: "Samarqand, Urgut" },
      { id: "legacy", title: "Driver", workplace: "Nukus" },
    ]);
    expect(hub.candidates[0]).toMatchObject({
      jobId: "job-1",
      jobTitle: "Driver",
    });
  });
  it("reads structured workplace before city, including old city-only vacancies", async () => {
    const record = {
      ...job,
      company_id: "co",
      status: "open",
      city: "Toshkent",
      region: "Andijon",
      district: "Asaka",
    };
    from
      .mockReturnValueOnce(query({ data: record, error: null }))
      .mockReturnValueOnce(
        query({
          data: { ...record, region: "  ", district: null },
          error: null,
        }),
      )
      .mockReturnValueOnce(
        query({
          data: { ...record, region: null, district: null, city: " " },
          error: null,
        }),
      );
    expect(await getJobTitleAndCompany("job-1")).toMatchObject({
      companyId: "co",
      workplace: "Andijon, Asaka",
      canHunt: true,
    });
    expect(await getJobTitleAndCompany("job-1")).toMatchObject({
      workplace: "Toshkent",
    });
    expect(await getJobTitleAndCompany("job-1")).toMatchObject({
      workplace: null,
    });
  });
  it("preserves server rank and only exposes public candidate card fields", async () => {
    rpc.mockResolvedValueOnce({
      data: [
        {
          ...profile,
          location_level: 2,
          desired_region: "Samarqand",
          desired_district: "Urgut",
          role_match: true,
          skills_matched: 2,
          availability: "immediate",
          lat: 41.29,
          lng: 69.22,
          phone: "private",
        },
        { id: "user-2", full_name: "B", location_level: 1 },
      ],
      error: null,
    });
    const area = {
      region: "Samarqand",
      district: "Urgut",
      lat: 39.39,
      lng: 67.24,
    };
    const rows = await getRecommendedCandidates("job-1", area);
    expect(rpc).toHaveBeenCalledWith("local_candidates", {
      p_job_id: "job-1",
      p_region: "Samarqand",
      p_district: "Urgut",
    });
    expect(rows).toMatchObject([
      {
        id: "user-1",
        locationLevel: 2,
        desiredRegion: "Samarqand",
        desiredDistrict: "Urgut",
        roleMatch: true,
        skillsMatched: 2,
        availability: "immediate",
      },
      { id: "user-2", locationLevel: 1 },
    ]);
    for (const key of ["lat", "lng", "phone"])
      expect(rows[0]).not.toHaveProperty(key);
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
    expect(rpc).toHaveBeenCalledWith("local_candidates", {
      p_job_id: "job-1",
      p_region: null,
      p_district: null,
    });
    await expect(getRecommendedCandidates("job-1")).rejects.toThrow(
      "Recommended candidates unavailable",
    );
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));
import { getApplicantResume } from "@/lib/data/applicant-resume";

describe("applicant resume", () => {
  afterEach(() => vi.restoreAllMocks());
  beforeEach(() => {
    rpc.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  it("reports a failed RPC instead of presenting an empty resume", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "database error" } });
    await expect(getApplicantResume("applicant")).rejects.toThrow(
      "Applicant resume unavailable",
    );
    expect(rpc).toHaveBeenCalledWith("get_applicant_resume", {
      p_applicant_id: "applicant",
    });
  });
  it("reports unavailable or unauthorized data", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(getApplicantResume("applicant")).rejects.toThrow(
      "Applicant resume unavailable",
    );
  });
  it("accepts an authorized, genuinely empty resume", async () => {
    rpc.mockResolvedValue({
      data: { experiences: [], educations: [], certificates: [], skills: [] },
      error: null,
    });
    const result = await getApplicantResume("applicant");
    expect(result.experiences).toEqual([]);
    expect(result.summary).toBe("");
  });
});

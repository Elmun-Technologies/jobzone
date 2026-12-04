import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { from, hasSupabase } = vi.hoisted(() => ({
  from: vi.fn(),
  hasSupabase: vi.fn(() => true),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from }),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase }));
import { getApplicantForJob } from "@/lib/data/employer-applicants";

function query(result: object) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  return chain;
}
afterEach(() => vi.restoreAllMocks());
beforeEach(() => {
  from.mockReset();
  hasSupabase.mockReturnValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("applicant detail data", () => {
  it("distinguishes query failures from a missing application", async () => {
    from.mockReturnValue(
      query({ data: null, error: { message: "database failure" } }),
    );
    await expect(getApplicantForJob("job", "application")).rejects.toThrow(
      "Applicant details unavailable",
    );
  });
  it("returns null for a missing or inaccessible application", async () => {
    from.mockReturnValue(query({ data: null, error: null }));
    await expect(getApplicantForJob("job", "application")).resolves.toBeNull();
  });
  it("surfaces profile lookup errors", async () => {
    from.mockReturnValueOnce(
      query({
        data: { id: "application", applicant_id: "applicant" },
        error: null,
      }),
    );
    from.mockReturnValueOnce(
      query({ data: null, error: { message: "database failure" } }),
    );
    await expect(getApplicantForJob("job", "application")).rejects.toThrow(
      "Applicant details unavailable",
    );
  });
});

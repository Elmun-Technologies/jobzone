import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  hasSupabase: vi.fn(() => true),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: mocks.from }),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: mocks.hasSupabase }));
import { getEmployerStats, getMyJobs } from "@/lib/data/employer";
function query(data: unknown, error: unknown = null) {
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn().mockResolvedValue({ data, error }),
  };
  q.select.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  return q;
}
beforeEach(() => {
  mocks.from.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
describe("employer job reads", () => {
  it("returns a real empty list when there are no jobs", async () => {
    mocks.from.mockReturnValue(query([]));
    expect(await getMyJobs("company")).toEqual([]);
  });
  it("does not mistake a failed read for free-first-post eligibility", async () => {
    mocks.from.mockReturnValue(query(null, { message: "offline" }));
    await expect(getEmployerStats("company")).rejects.toThrow(
      "Employer jobs unavailable",
    );
  });
  it("recognizes a published job in successful results", async () => {
    mocks.from.mockReturnValue(
      query([{ id: "job", status: "closed", applicants_count: 2 }]),
    );
    expect(await getEmployerStats("company")).toMatchObject({
      hasPublishedBefore: true,
      totalApplicants: 2,
    });
  });
});

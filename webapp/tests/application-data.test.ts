import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getUser: vi.fn(),
  hasSupabase: vi.fn(() => true),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: mocks.from,
    auth: { getUser: mocks.getUser },
  }),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: mocks.hasSupabase }));
import { getMyApplications, hasApplied } from "@/lib/data/applications";
function query(data: unknown, error: unknown = null) {
  const result = { data, error };
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    order: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (
      resolve: (v: typeof result) => unknown,
      reject: (e: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  q.select.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  q.in.mockReturnValue(q);
  q.order.mockReturnValue(q);
  return q;
}
beforeEach(() => {
  mocks.from.mockReset();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "user" } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
describe("application reads", () => {
  it("returns real empty results", async () => {
    mocks.from.mockReturnValueOnce(query([]));
    expect(await getMyApplications()).toEqual([]);
  });
  it("surfaces failed reads instead of presenting an empty list", async () => {
    mocks.from.mockReturnValueOnce(query(null, { message: "offline" }));
    await expect(getMyApplications()).rejects.toThrow(
      "Applications unavailable",
    );
    mocks.from
      .mockReturnValueOnce(query([{ id: "app", job_id: "job" }]))
      .mockReturnValueOnce(query(null, { message: "offline" }));
    await expect(getMyApplications()).rejects.toThrow(
      "Applications unavailable",
    );
  });
  it("distinguishes no prior application from a failed lookup", async () => {
    mocks.from
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query(null, { message: "offline" }));
    await expect(hasApplied("job")).resolves.toBe(false);
    await expect(hasApplied("job")).rejects.toThrow(
      "Application status unavailable",
    );
  });
});

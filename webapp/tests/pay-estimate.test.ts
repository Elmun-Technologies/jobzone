// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { getJobListing } from "@/lib/data/jobs";
import { toJob } from "@/lib/data/mappers";
import {
  employerInitial,
  isUnnamedEmployer,
  payEstimateText,
  toPayEstimate,
} from "@/lib/pay-estimate";
import { jobPostingJsonLd } from "@/lib/seo";

const db = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  rpc: vi.fn(),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => {
  const chain: Record<string, unknown> = {};
  const proxy: unknown = new Proxy(chain, {
    get: (_t, key) =>
      key === "then"
        ? (done: (v: unknown) => void) =>
            done({ data: db.rows, error: null, count: db.rows.length })
        : () => proxy,
  });
  const client = {
    auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => proxy,
    rpc: db.rpc,
  };
  return { createClient: async () => client, createPublicClient: () => client };
});

describe("the market's usual pay", () => {
  it("is asked only for vacancies that state none, and shown as a range", async () => {
    db.rows = [
      { id: "a", salary_period: "month" },
      { id: "b", salary_min: 5_000_000, salary_period: "month" },
      { id: "c", salary_period: "day" },
    ];
    db.rpc.mockResolvedValue({
      data: [
        {
          job_id: "a",
          low: 4_000_000,
          high: 6_500_000,
          employers: 12,
          local: true,
        },
      ],
      error: null,
    });
    const { jobs } = await getJobListing({ limit: 20 });
    expect(db.rpc).toHaveBeenCalledWith("job_pay_estimates", { p_ids: ["a"] });
    expect(jobs.map((j) => j.payEstimate?.employers)).toEqual([
      12,
      undefined,
      undefined,
    ]);
    expect(payEstimateText(jobs[0].payEstimate!, "uz")).toContain(
      "4 – 6,5 mln",
    );
  });

  it("keeps the list when the answer does not come", async () => {
    db.rows = [{ id: "a", salary_period: "month" }];
    db.rpc.mockResolvedValue({ data: null, error: { message: "no such rpc" } });
    expect((await getJobListing({ limit: 20 })).jobs).toHaveLength(1);
    db.rpc.mockRejectedValue(new Error("offline"));
    expect((await getJobListing({ limit: 20 })).jobs).toHaveLength(1);
  });

  it("writes one figure when both ends are equal and refuses nonsense", () => {
    const e = { low: 5_000_000, high: 5_000_000, employers: 6, local: false };
    expect(payEstimateText(e, "ru")).not.toContain("–");
    expect(toPayEstimate({ low: 0, high: 5, employers: 6 })).toBeNull();
    expect(toPayEstimate({ low: 6, high: 5, employers: 6 })).toBeNull();
  });
});

describe("an advert that does not name its employer", () => {
  const row = {
    id: "a",
    title: "Oshpaz",
    company_name: "Вакансии в Намангане",
    source_name: "Вакансии в Намангане",
    source_url: "https://t.me/x/1",
  };
  it("is not credited to the channel", () => {
    expect(isUnnamedEmployer(toJob(row))).toBe(true);
    expect(employerInitial(toJob(row))).toBe("O");
    const named = toJob({ ...row, company_name: "Korzinka" });
    expect(isUnnamedEmployer(named)).toBe(false);
    expect(employerInitial(named)).toBe("K");
    expect(isUnnamedEmployer(toJob({ id: "b", company_name: "" }))).toBe(false);
  });
  it("is confidential to Google, and an estimate never reaches it", () => {
    const job = {
      ...toJob(row),
      payEstimate: { low: 4e6, high: 6e6, employers: 9, local: true },
    };
    const ld = JSON.stringify(jobPostingJsonLd(job));
    expect(ld).toContain('"name":"confidential"');
    expect(ld).not.toContain("baseSalary");
  });
});

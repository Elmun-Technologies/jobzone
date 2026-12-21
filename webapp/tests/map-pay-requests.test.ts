// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadMoreMapJobs } from "@/lib/actions/jobs";
import { getMapJobs } from "@/lib/data/jobs";

vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => client }));

const feed: { params: URLSearchParams; count: boolean }[] = [];
const client = createClient("http://127.0.0.1:54321", "test", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/dismissed_jobs"))
        return Response.json([{ job_id: "archived" }]);
      const params = url.searchParams;
      feed.push({
        params,
        count:
          new Headers(init?.headers).get("prefer")?.includes("count=exact") ??
          false,
      });
      const start = Number(params.get("offset"));
      const end = Math.min(start + Number(params.get("limit")), 2001);
      return Response.json(
        Array.from({ length: end - start }, (_, idx) => ({
          id: String(start + idx),
          salary_period:
            params.get("salary_period") === "eq.day" ? "day" : null,
        })),
        {
          headers: { "content-range": `${start}-${end - 1}/2001` },
        },
      );
    },
  },
});
const actor = vi.spyOn(client.auth, "getUser");
beforeEach(() => {
  feed.length = 0;
  actor.mockResolvedValue({
    data: { user: { id: "actor" } },
    error: null,
  } as Awaited<ReturnType<typeof client.auth.getUser>>);
});

describe("pay scope in map reads", () => {
  it.each([false, true])(
    "applies the pay condition before count and range on all three pages, daily=%s",
    async (daily) => {
      const first = await getMapJobs(undefined, daily);
      expect(first.jobs).toHaveLength(2000);
      expect(first.total).toBe(2001);
      const next = await loadMoreMapJobs(2000, daily);
      expect(next?.jobs).toHaveLength(1);
      expect(next?.jobs[0].salaryPeriod).toBe(daily ? "day" : "");
      expect(next?.nextOffset).toBeNull();
      expect(feed.map((f) => f.count)).toEqual([true, false, true]);
      expect(feed.map((f) => f.params.get("offset"))).toEqual([
        "0",
        "1000",
        "2000",
      ]);
      for (const { params } of feed) {
        expect(params.get("salary_period")).toBe(daily ? "eq.day" : null);
        expect(params.get("or")).toBe(
          daily ? null : "(salary_period.neq.day,salary_period.is.null)",
        );
        expect(params.get("id")).toBe("not.in.(archived)");
        expect(params.get("select")?.split(",")).toEqual(
          expect.arrayContaining([
            "salary_period",
            "require_cover_letter",
            "screening_questions",
            "source_url",
          ]),
        );
      }
    },
  );
});

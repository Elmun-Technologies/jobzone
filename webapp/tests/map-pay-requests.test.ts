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

it("filters the entire map on the server before the result window", async () => {
  await loadMoreMapJobs(0, false, {
    q: "Водитель",
    bounds: [39, 64, 40, 65],
    jobType: "full_time",
    schedule: true,
  });
  const { params } = feed[0];
  expect(params.getAll("map_lat")).toEqual(["gte.39", "lte.40"]);
  expect(params.getAll("map_lng")).toEqual(["gte.64", "lte.65"]);
  expect(params.get("search_text")).toBe("like.%voditel%");
  expect(params.get("job_type")).toBe("eq.full_time");
  expect(params.get("schedule_pattern")).toBe("eq.2_2");
  expect(params.get("id")).toBe("not.in.(archived)");
});
it("rejects reversed, non-finite or out-of-domain boxes", async () => {
  for (const bounds of [
    [40, 64, 39, 65],
    [39, NaN, 40, 65],
    [39, 64, 91, 65],
  ] as [number, number, number, number][]) {
    expect(await loadMoreMapJobs(0, false, { bounds })).toBeNull();
  }
  expect(feed).toHaveLength(0);
});

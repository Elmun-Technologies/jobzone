// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadMoreJobs, loadMoreMapJobs } from "@/lib/actions/jobs";
import {
  getJobCount,
  getJobListing,
  getMapJobs,
  getOpenJobs,
  getRecommendedJobs,
} from "@/lib/data/jobs";
import type { LocalArea } from "@/lib/local-area";

const area: LocalArea = {
  region: "Toshkent shahri",
  district: "Chilonzor",
  lat: 41.29,
  lng: 69.21,
};
const args = {
  p_region: area.region,
  p_district: area.district,
  p_lat: area.lat,
  p_lng: area.lng,
};
const readArea = vi.fn(async () => area);

vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => client }));
vi.mock("@/lib/local-area-server", () => ({ readLocalArea: () => readArea() }));

const requests: { url: URL; body: unknown; prefer: string | null }[] = [];
let pendingMigration = false;
const client = createClient("http://127.0.0.1:54321", "test", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      requests.push({
        url,
        prefer: new Headers(init?.headers).get("prefer"),
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      });
      if (url.pathname.endsWith("/dismissed_jobs"))
        return Response.json([{ job_id: "hidden" }]);
      if (pendingMigration && url.pathname.includes("/rpc/local_"))
        return Response.json(
          { code: "PGRST202", message: "missing RPC" },
          { status: 404 },
        );
      if (
        url.pathname.endsWith("/job_map_feed") &&
        url.searchParams.get("offset") === "2000"
      ) {
        return Response.json([{ id: "j2001" }, { id: "j2002" }], {
          headers: { "content-range": "2000-2001/2003" },
        });
      }
      if (init?.method === "HEAD")
        return new Response(null, { headers: { "content-range": "*/58" } });
      return Response.json(
        [
          {
            id: "close",
            salary_min: 3_000_000,
            region: area.region,
            district: area.district,
            city: "Toshkent",
            lat: 41.29,
            lng: 69.21,
          },
          {
            id: "national",
            salary_min: 3_000_000,
            region: "Buxoro",
            city: "Buxoro",
            lat: 39.76,
            lng: 64.42,
          },
        ],
        { headers: { "content-range": "0-1/58" } },
      );
    },
  },
});
const user = vi.spyOn(client.auth, "getUser");
beforeEach(() => {
  requests.length = 0;
  readArea.mockClear();
  pendingMigration = false;
  user.mockResolvedValue({
    data: { user: { id: "me" } },
    error: null,
  } as Awaited<ReturnType<typeof client.auth.getUser>>);
});

describe("first job search page", () => {
  it.each([
    [null, "/rest/v1/job_search_feed"],
    [area, "/rest/v1/rpc/local_job_feed"],
  ] as const)(
    "reads rows, total and exclusions once for area %j",
    async (preference, path) => {
      const { jobs, count } = await getJobListing(
        { q: "Kassir", limit: 2 },
        preference,
      );
      expect(jobs).toHaveLength(2);
      expect(count).toBe(58);
      expect(requests.map((r) => r.url.pathname)).toEqual([
        "/rest/v1/dismissed_jobs",
        path,
      ]);
      const { url, prefer } = requests[1];
      expect(prefer).toContain("count=exact");
      expect(url.searchParams.get("search_text")).toBe("like.%kassir%");
      expect(url.searchParams.get("id")).toBe("not.in.(hidden)");
      expect(url.searchParams.has("order")).toBe(!preference);
      const columns = url.searchParams.get("select")?.split(",");
      expect(columns).toEqual(
        expect.arrayContaining([
          "region",
          "district",
          "screening_questions",
          "source_url",
          "require_cover_letter",
        ]),
      );
      for (const omitted of [
        "description",
        "requirements",
        "benefits",
        "source_contact",
        "contact_phone",
        "search_text",
        "*",
      ])
        expect(columns).not.toContain(omitted);
    },
  );
  it("uses the exact radius count from the same bounded pool, not the database's bounding-box total", async () => {
    const { jobs, count } = await getJobListing(
      { near: { lat: 41.29, lng: 69.21 }, radiusKm: 5, limit: 1 },
      area,
    );
    expect(jobs.map((j) => j.id)).toEqual(["close"]);
    expect(count).toBe(1);
    expect(requests).toHaveLength(2);
    expect(requests[1].url.searchParams.get("limit")).toBe("200");
    expect(requests[1].prefer ?? "").not.toContain("count=exact");
  });
});

describe("location preference on dynamic job feeds", () => {
  it("sends the regional RPC its area privately, keeps keyword/facet filters and never reorders or excludes other regions", async () => {
    const query = {
      q: "Ўқитувчи",
      category: "Education",
      verified: true,
      limit: 20,
    };
    const jobs = await getOpenJobs(query, area);
    expect(jobs.map((j) => j.id)).toEqual(["close", "national"]);
    expect(jobs[0]).toMatchObject({
      region: area.region,
      district: area.district,
    });
    const { url, body } = requests.at(-1)!;
    expect(url.pathname).toBe("/rest/v1/rpc/local_job_feed");
    expect(body).toEqual(args);
    expect(url.searchParams.get("search_text")).toBe("like.%oqituvchi%");
    expect(url.searchParams.get("category_name")).toBe("eq.Education");
    expect(url.searchParams.get("company_is_verified")).toBe("eq.true");
    expect(url.searchParams.get("id")).toBe("not.in.(hidden)");
    expect(url.searchParams.get("limit")).toBe("20");
    for (const param of [
      "order",
      "region",
      "city",
      "lat",
      "lng",
      "district",
      "p_lat",
      "p_district",
    ])
      expect(url.searchParams.has(param)).toBe(false);
    expect(await getJobCount(query)).toBe(58);
    expect(requests.at(-1)?.url.pathname).toBe("/rest/v1/job_search_feed");
  });
  it("keeps offset paging on the same RPC and re-reads the trusted server cookie", async () => {
    await loadMoreJobs({ q: "kassir", limit: 20 }, 40, true);
    const { url, body } = requests.at(-1)!;
    expect(requests.at(-1)?.prefer ?? "").not.toContain("count=exact");
    expect(readArea).toHaveBeenCalledOnce();
    expect(url.pathname).toBe("/rest/v1/rpc/local_job_feed");
    expect(url.searchParams.get("offset")).toBe("40");
    expect(url.searchParams.get("limit")).toBe("20");
    expect(url.searchParams.has("order")).toBe(false);
    expect(body).toEqual(args);
    await loadMoreJobs({ q: "sotuvchi", limit: 20 }, 5040, false);
    expect(requests.at(-1)?.url.searchParams.get("offset")).toBe("5040");
    expect(readArea).toHaveBeenCalledOnce();
    expect(requests.at(-1)?.url.pathname).toBe("/rest/v1/job_search_feed");
  });
  it.each([
    { city: "Buxoro" },
    { region: "Andijon" },
    { sort: "recent" },
    { sort: "salary" },
    { sort: "nearest", near: { lat: 41, lng: 69 } },
    { radiusKm: 5, near: { lat: 41, lng: 69 } },
  ])("honors explicit location and sort %j", async (query) => {
    await getOpenJobs(query, area);
    expect(requests.at(-1)?.url.pathname).toBe("/rest/v1/job_feed");
    expect(requests.at(-1)?.url.searchParams.has("order")).toBe(true);
    expect(
      requests.some((r) => r.url.pathname.includes("local_job_feed")),
    ).toBe(false);
  });
  it("reads one bounded map page after 2,000 with stable order and personal archives excluded", async () => {
    for (const offset of [-1, 0.5, Number.MAX_SAFE_INTEGER])
      expect(await loadMoreMapJobs(offset)).toBeNull();
    expect(requests).toHaveLength(0);
    const page = await loadMoreMapJobs(2000);
    expect(page?.jobs.map((j) => j.id)).toEqual(["j2001", "j2002"]);
    expect(page).toMatchObject({ total: 2003, nextOffset: 2002 });
    const { url } = requests.at(-1)!;
    expect(url.pathname).toBe("/rest/v1/job_map_feed");
    expect(url.searchParams.get("limit")).toBe("1000");
    expect(url.searchParams.get("offset")).toBe("2000");
    expect(url.searchParams.get("status")).toBe("eq.open");
    expect(url.searchParams.get("id")).toBe("not.in.(hidden)");
    expect(url.searchParams.get("order")).toBe(
      "boost_active.desc,posted_at.desc,id.asc",
    );
  });
  it("leaves the map and the anonymous default unchanged", async () => {
    user.mockResolvedValue({
      data: { user: null },
      error: null,
    } as unknown as Awaited<ReturnType<typeof client.auth.getUser>>);
    await getMapJobs(20);
    await getOpenJobs({});
    expect(requests.map((r) => r.url.pathname)).toEqual([
      "/rest/v1/job_map_feed",
      "/rest/v1/job_feed",
    ]);
    await getOpenJobs({}, area);
    expect(requests.at(-1)?.url.pathname).toBe("/rest/v1/rpc/local_job_feed");
    expect(await getRecommendedJobs(area)).toEqual([]);
    expect(requests).toHaveLength(3);
  });
  it("selects the location-aware resume RPC only for signed-in seekers with an area", async () => {
    await getRecommendedJobs(area);
    expect(requests.at(-1)?.url.pathname).toBe(
      "/rest/v1/rpc/local_recommended_jobs",
    );
    expect(requests.at(-1)?.body).toEqual(args);
    await getRecommendedJobs(null);
    expect(requests.at(-1)?.url.pathname).toBe("/rest/v1/rpc/recommended_jobs");
  });
  it("uses the original national feeds during a schema-cache rollout", async () => {
    pendingMigration = true;
    const rows = await getOpenJobs(
      { q: "Oshpaz", offset: 20, limit: 20 },
      area,
    );
    expect(rows).toHaveLength(2);
    const { url } = requests.at(-1)!;
    expect(url.pathname).toBe("/rest/v1/job_search_feed");
    expect(url.searchParams.get("offset")).toBe("20");
    expect(url.searchParams.get("id")).toBe("not.in.(hidden)");
    await getRecommendedJobs(area);
    expect(requests.at(-1)?.url.pathname).toBe("/rest/v1/rpc/recommended_jobs");
  });
});

describe("regular and daily rate listing", () => {
  it.each([true, false])(
    "filters local and national requests, exact totals and the next page before pagination, daily=%s",
    async (daily) => {
      const query = { q: "Kassir", limit: 10, salaryMin: 100000, daily };
      await getJobListing(query, area);
      await getJobCount(query);
      await loadMoreJobs(query, 10, true);
      pendingMigration = true;
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await getJobListing(query, area);
      } finally {
        warn.mockRestore();
      }
      const pages = requests.filter(
        (r) => !r.url.pathname.endsWith("dismissed_jobs"),
      );
      expect(pages).toHaveLength(5);
      for (const { url } of pages) {
        expect(url.searchParams.get("salary_period")).toBe(
          daily ? "eq.day" : null,
        );
        expect(url.searchParams.getAll("or")).toEqual([
          ...(daily ? [] : ["(salary_period.neq.day,salary_period.is.null)"]),
          "(salary_max.gte.100000,salary_min.gte.100000)",
        ]);
      }
      expect(pages[2].url.searchParams.get("offset")).toBe("10");
      expect(pages.at(-1)?.url.pathname).toBe("/rest/v1/job_search_feed");
    },
  );
});

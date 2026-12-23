// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getJobCount, getOpenJobs } from "@/lib/data/jobs";
import {
  foldJobSearch,
  jobSearchPattern,
  jobSearchWords,
} from "@/lib/search-term";

vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => client }));

// Exercise the real PostgREST serializer, including repeated keys and the
// interaction with .or() salary facets. No backend or network needed.
const requests: URL[] = [];
const client = createClient("http://127.0.0.1:54321", "test", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      requests.push(url);
      if (url.pathname.endsWith("/dismissed_jobs")) {
        return Response.json([{ job_id: "archived" }]);
      }
      if (init?.method === "HEAD") {
        return new Response(null, { headers: { "content-range": "*/7" } });
      }
      return Response.json([]);
    },
  },
});

beforeEach(() => {
  requests.length = 0;
  vi.spyOn(client.auth, "getUser").mockResolvedValue({
    data: { user: { id: "test-user" } },
    error: null,
  } as Awaited<ReturnType<typeof client.auth.getUser>>);
});

describe("job keyword matching", () => {
  it("folds Uzbek and mixed-script terms, keeping literal marks in technical titles", () => {
    expect(foldJobSearch("Бошланғич ЎҚИТУВЧИ ҲАЙДОВЧИ Ёрдамчи етказиш")).toBe(
      foldJobSearch("Boshlang‘ich o'qituvchi haydovchi yordamchi yetkazish"),
    );
    expect(jobSearchWords("GʹISHT, ғишт O′rinbosar C++ C#")).toEqual([
      "gisht",
      "orinbosar",
      "c++",
      "c#",
    ]);
    expect(jobSearchPattern("100%_test")).toBe("%100\\%\\_test%");
    expect(jobSearchWords(" '%__ ,()*:\\ ")).toEqual([]);
    expect(jobSearchWords("one one 2 3 4 5 6 7 8 9")).toHaveLength(8);
    expect(jobSearchWords("x".repeat(120) + " b")).toEqual(["x".repeat(120)]);
  });

  it("sends the same safe AND filters to results and exact count", async () => {
    const query = {
      q: "Ўқитувчи G‘alaba (ta'lim), C++ 100% _x &status=closed",
      city: "Toshkent",
      salaryMin: 4000000,
      nightShift: true,
    };
    await getOpenJobs(query);
    expect(await getJobCount(query)).toBe(7);
    const searches = requests.filter((u) =>
      u.pathname.endsWith("/job_search_feed"),
    );
    expect(searches).toHaveLength(2);
    for (const { searchParams: params } of searches) {
      expect(params.getAll("search_text")).toEqual([
        "like.%oqituvchi%",
        "like.%galaba%",
        "like.%talim%",
        "like.%c++%",
        "like.%100\\%%",
        "like.%\\_x%",
        "like.%status%",
        "like.%closed%",
      ]);
      expect(params.getAll("status")).toEqual(["eq.open"]);
      expect(params.getAll("or")).toEqual([
        "(salary_period.neq.day,salary_period.is.null)",
        "(salary_max.gte.4000000,salary_min.gte.4000000)",
      ]);
      expect(params.get("city")).toBe(
        "in.(Tashkent,Toshkent,Toshkent shahri)",
      );
      expect(params.get("night_shift")).toBe("eq.true");
      expect(params.get("id")).toBe("not.in.(archived)");
    }
  });

  it("measures the same ordered candidate pool for a radius count and results", async () => {
    const query = { q: "ошпаз", near: { lat: 41.3, lng: 69.2 }, radiusKm: 5 };
    await getOpenJobs(query);
    await getJobCount(query);
    const searches = requests.filter((u) =>
      u.pathname.endsWith("/job_search_feed"),
    );
    expect(searches).toHaveLength(2);
    for (const { searchParams } of searches) {
      expect(searchParams.get("order")).toBe(
        "boost_active.desc,posted_at.desc,id.asc",
      );
      expect(searchParams.get("limit")).toBe("200");
      expect(searchParams.get("search_text")).toBe("like.%oshpaz%");
    }
  });

  it("keeps the existing feed for browsing", async () => {
    await getOpenJobs({ city: "Toshkent" });
    expect(requests.at(-1)?.pathname).toBe("/rest/v1/job_feed");
    expect(requests.at(-1)?.searchParams.has("search_text")).toBe(false);
  });
});

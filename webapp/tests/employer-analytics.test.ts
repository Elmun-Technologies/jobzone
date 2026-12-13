import { describe, expect, it } from "vitest";

import {
  analyticsTotals,
  readEmployerAnalytics,
} from "@/lib/employer-analytics";

describe("employer analytics (0118)", () => {
  it("reads the payload defensively", () => {
    const a = readEmployerAnalytics({
      days: 7,
      jobs: [
        {
          job_id: "j1",
          title: "Omborchi",
          status: "open",
          views: 200,
          applications: 5,
          interviews: 2,
          hired: 1,
        },
        { job_id: "j2", title: "Qorovul", views: "50", applications: null },
      ],
      daily: [{ day: "2026-12-01", views: 10, applications: 1 }],
    });
    expect(a.days).toBe(7);
    expect(a.jobs[1]).toMatchObject({ views: 50, applications: 0, hired: 0 });
    expect(a.daily).toEqual([
      { day: "2026-12-01", views: 10, applications: 1 },
    ]);
    expect(readEmployerAnalytics(null)).toEqual({
      days: 30,
      jobs: [],
      daily: [],
    });
  });

  it("sums the window and gives applications per 100 views", () => {
    const t = analyticsTotals(
      readEmployerAnalytics({
        jobs: [
          { views: 200, applications: 5, interviews: 2, hired: 1 },
          { views: 50, applications: 0, interviews: 0, hired: 0 },
        ],
      }),
    );
    expect(t).toEqual({
      views: 250,
      applications: 5,
      interviews: 2,
      hired: 1,
      conversion: 2,
    });
    expect(analyticsTotals(readEmployerAnalytics({})).conversion).toBeNull();
  });
});

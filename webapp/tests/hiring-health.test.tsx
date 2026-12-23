import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

import { HiringHealth } from "@/components/admin/hiring-health";

// The shapes the functions return (0142, 0147): one object, one object, rows.
const answers: Record<string, { data: unknown; error: unknown }> = {};
beforeEach(() => {
  answers.hiring_metrics = {
    data: { views: 7, applications: 0, unpaid: 0 },
    error: null,
  };
  answers.discovery_review = {
    data: { missing_map_point: 41, daily_review: 5 },
    error: null,
  };
  answers.review_inventory = {
    data: [
      {
        job_id: "job-1",
        title: "Sotuvchi",
        signals: ["no_contact"],
        quality: 55,
        source_import: true,
      },
    ],
    error: null,
  };
  rpc.mockImplementation(async (name: string) => answers[name]);
});

describe("HiringHealth", () => {
  it("shows each answer in its own place", async () => {
    render(await HiringHealth({ offset: 0 }));
    expect(screen.getByText("41")).toBeTruthy();
    expect(screen.getByText("Sotuvchi").getAttribute("href")).toBe(
      "/jobs/job-1",
    );
    expect(screen.getByText(/Aloqa usulini tekshiring/)).toBeTruthy();
  });

  it("keeps the figures when the list of vacancies cannot be read", async () => {
    answers.review_inventory = { data: null, error: { message: "timeout" } };
    render(await HiringHealth({ offset: 0 }));
    expect(screen.getByText("7")).toBeTruthy();
    expect(
      screen.getByText("E’lonlar ro‘yxatini yuklab bo‘lmadi."),
    ).toBeTruthy();
  });
});

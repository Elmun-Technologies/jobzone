import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { JobCard } from "@/components/jobs/job-card";
import { makeJob } from "./fixtures";

vi.mock("next-intl", () => ({
  useTranslations: () =>
    Object.assign((key: string) => key, { has: () => true }),
  useLocale: () => "uz",
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    prefetch,
  }: {
    href: string;
    children: ReactNode;
    prefetch?: boolean;
  }) => (
    <a href={href} data-prefetch={String(prefetch)}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/commute/commute-badge", () => ({
  CommuteBadge: () => null,
}));
vi.mock("@/components/jobs/job-card-actions", () => ({
  JobCardActions: () => <button>Save</button>,
}));
vi.mock("@/components/jobs/quick-apply-button", () => ({
  QuickApplyButton: ({ needsForm }: { needsForm: boolean }) => (
    <button>{needsForm ? "Apply with form" : "Quick apply"}</button>
  ),
}));

afterEach(cleanup);

describe("vacancy card", () => {
  it("keeps a single descriptive title link separate from actions without prefetching every detail", () => {
    render(
      <JobCard
        job={makeJob({ title: "Sotuvchi", requireCoverLetter: true })}
      />,
    );
    const card = within(screen.getByRole("article"));
    const link = card.getByRole("link", { name: "Sotuvchi" });
    expect(link).toHaveAttribute("href", "/jobs/j1");
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(card.getByRole("heading")).toContainElement(link);
    expect(card.getByRole("button", { name: "Save" }).closest("a")).toBeNull();
    expect(
      card.getByRole("button", { name: "Apply with form" }).closest("a"),
    ).toBeNull();
  });
  it("keeps imported vacancies viewable and closed ones off the detail route, both without quick apply", () => {
    const { rerender } = render(
      <JobCard job={makeJob({ sourceUrl: "https://example.org/vacancy" })} />,
    );
    expect(screen.getByRole("link")).toHaveAttribute("href", "/jobs/j1");
    expect(screen.queryByRole("button", { name: /apply/i })).toBeNull();
    rerender(<JobCard job={makeJob({ status: "closed" })} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: /apply/i })).toBeNull();
    expect(screen.getByText(/positionClosed/)).toBeVisible();
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  usePathname: () => "/admin",
}));

import { SidebarNav } from "@/components/admin/sidebar-nav";
import type { AdminNavGroup } from "@/lib/admin/nav";

describe("UX & perimeter polish (#354 reconciliation)", () => {
  it("hides disabled admin nav items and empty groups instead of dead coming-soon rows", () => {
    const groups: AdminNavGroup[] = [
      {
        label: "Moderation",
        items: [
          { key: "dashboard", label: "Dashboard", href: "/admin", enabled: true },
          { key: "blog", label: "Blog", href: "/admin/blog", enabled: false },
        ],
      },
      {
        label: "Unreleased",
        items: [
          {
            key: "products",
            label: "Products",
            href: "/admin/products",
            enabled: false,
          },
        ],
      },
    ];

    render(<SidebarNav groups={groups} />);
    expect(screen.getByText("Moderation")).toBeDefined();
    expect(screen.getByText("Dashboard")).toBeDefined();
    expect(screen.queryByText("Blog")).toBeNull();
    expect(screen.queryByText("Unreleased")).toBeNull();
    expect(screen.queryByText("Products")).toBeNull();
  });

  it("preserves auth + payload guards alongside CORS allowlist and rate-limiting on AI Edge Functions", () => {
    const repoRoot = join(process.cwd(), "..");
    const corsSrc = readFileSync(
      join(repoRoot, "supabase/functions/_shared/cors.ts"),
      "utf8",
    );
    expect(corsSrc).toContain("https://yollla.uz");
    expect(corsSrc).toContain("https://www.yollla.uz");
    expect(corsSrc).toContain("export function corsFor");

    const genJobSrc = readFileSync(
      join(repoRoot, "supabase/functions/generate-job-content/index.ts"),
      "utf8",
    );
    expect(genJobSrc).toContain("requireUserOrEdgeSecret(req)");
    expect(genJobSrc).toContain("checkRateLimit(");
    expect(genJobSrc).toContain("corsFor(req)");

    const parseResSrc = readFileSync(
      join(repoRoot, "supabase/functions/parse-resume/index.ts"),
      "utf8",
    );
    expect(parseResSrc).toContain("requireUserOrEdgeSecret(req)");
    expect(parseResSrc).toContain("checkRateLimit(");
    expect(parseResSrc).toContain("14_000_000");
    expect(parseResSrc).toContain("corsFor(req)");
  });
});

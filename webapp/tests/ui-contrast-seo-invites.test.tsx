import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replaceMock = vi.fn();
let mockSearchString = "q=Kassir";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => "/uz/jobs",
  useSearchParams: () => new URLSearchParams(mockSearchString),
}));

vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: () => true,
}));

const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: rpcMock }),
}));

vi.mock("@/components/jobs/save-search-button", () => ({
  SaveSearchButton: () => <div data-testid="save-search-stub" />,
}));

import { deleteAccount } from "../../supabase/functions/delete-account/cleanup.ts";
import uzMessages from "../messages/uz.json";
import { JobToolbar } from "@/components/jobs/job-toolbar";
import { JobJsonLd } from "@/components/seo/job-json-ld";
import { inviteCandidate } from "@/lib/actions/invite";

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectSourceFiles(full, acc);
    else if (/\.(ts|tsx)$/.test(entry)) acc.push(full);
  }
  return acc;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSearchString = "q=Kassir";
});

describe("0097 — Light-mode Volt contrast invariant, JSON-LD XSS defense, JobToolbar & Invites", () => {
  it("forbids unreadable bare `text-primary` on light surfaces across webapp/src", () => {
    const srcRoot = join(process.cwd(), "src");
    const offenders: string[] = [];
    for (const file of collectSourceFiles(srcRoot)) {
      const content = readFileSync(file, "utf8");
      // No exemptions: volt text on the ink panel uses `text-ink-accent`.
      if (/(?<![-\w])text-primary(?![-\w])/.test(content)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("escapes </script> XSS payloads and preserves USD / single-bound salaries in JobJsonLd", () => {
    const { container } = render(
      <JobJsonLd
        title='Haydovchi </script><script>alert("xss")</script>'
        description="6/1 smena & tushlik"
        datePosted="2026-12-04T10:00:00.000Z"
        employmentType="part-time"
        hiringOrganizationName="Yolla <Logistika>"
        city="Toshkent"
        salaryMin={600}
        currency="USD"
      />,
    );

    const script = container.querySelector(
      'script[type="application/ld+json"]',
    );
    expect(script).not.toBeNull();
    const raw = script!.innerHTML;
    expect(raw).not.toContain("</script>");
    expect(raw).toContain("\\u003c/script\\u003e");

    const parsed = JSON.parse(raw);
    expect(parsed.employmentType).toBe("PART_TIME");
    expect(parsed.baseSalary).toEqual({
      "@type": "MonetaryAmount",
      currency: "USD",
      value: {
        "@type": "QuantitativeValue",
        minValue: 600,
        unitText: "MONTH",
      },
    });
  });

  it("clears and re-syncs the /jobs search input when URL searchParams change", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="uz" messages={uzMessages}>
        <JobToolbar />
      </NextIntlClientProvider>,
    );

    const input = screen.getByRole("combobox", {
      name: uzMessages.jobs.search,
    }) as HTMLInputElement;
    expect(input.value).toBe("Kassir");

    // Clicking the inline clear button removes `q` cleanly
    fireEvent.click(screen.getByLabelText(uzMessages.jobs.clear));
    expect(replaceMock).toHaveBeenCalledWith("/uz/jobs");

    // External URL param change (e.g. Back/Forward navigation) updates the input value
    mockSearchString = "q=Haydovchi";
    rerender(
      <NextIntlClientProvider locale="uz" messages={uzMessages}>
        <JobToolbar />
      </NextIntlClientProvider>,
    );
    expect(
      (
        screen.getByRole("combobox", {
          name: uzMessages.jobs.search,
        }) as HTMLInputElement
      ).value,
    ).toBe("Haydovchi");
  });

  it("validates UUIDs in inviteCandidate and checks Edge Function 0097 invariants", async () => {
    expect(await inviteCandidate("bad-id", "also-bad")).toEqual({
      error: true,
    });
    expect(rpcMock).not.toHaveBeenCalled();

    const validJob = "00000000-0000-0000-0000-000000000011";
    const validCand = "00000000-0000-0000-0000-000000000022";
    rpcMock.mockResolvedValueOnce({ error: null });
    expect(await inviteCandidate(validJob, validCand)).toEqual({ ok: true });

    const repoRoot = join(process.cwd(), "..");
    const agoraSrc = readFileSync(
      join(repoRoot, "supabase/functions/agora-token/index.ts"),
      "utf8",
    );
    expect(agoraSrc).toContain("requireUserOrEdgeSecret(req)");

    const reindexSrc = readFileSync(
      join(repoRoot, "supabase/functions/meili-reindex/index.ts"),
      "utf8",
    );
    expect(reindexSrc).toContain("index.deleteAllDocuments()");
  });

  it("removes certificate, introduction video and résumé objects before account deletion", async () => {
    const uid = "00000000-0000-4000-a000-000000000022";
    const inventory = [
      { bucket_id: "certificates", name: uid + "/certs/award.pdf" },
      { bucket_id: "intro-videos", name: uid + "/intro.mp4" },
      { bucket_id: "resumes", name: uid + "/cv.pdf" },
    ];
    const operations: string[] = [];
    const result = await deleteAccount(uid, {
      async list() {
        return operations.length ? [] : inventory;
      },
      async remove(bucket, names) {
        operations.push(...names.map((name) => bucket + "/" + name));
      },
      async deleteUser() {
        operations.push("auth");
      },
    });
    expect(result).toBe("ok");
    expect(operations).toEqual([
      ...inventory.map((row) => row.bucket_id + "/" + row.name),
      "auth",
    ]);
  });
});

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../messages/en.json";
import ru from "../messages/ru.json";
import uz from "../messages/uz.json";

const mocks = vi.hoisted(() => ({
  hasSupabase: vi.fn(() => true),
  publicFrom: vi.fn(),
  publicRpc: vi.fn(),
  serverFrom: vi.fn(),
  serverRpc: vi.fn(),
  getUser: vi.fn(),
  adminFrom: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  redirect: vi.fn((path: string): never => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  revalidatePath: mocks.revalidatePath,
  revalidateTag: mocks.revalidateTag,
  updateTag: mocks.updateTag,
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: () => mocks.hasSupabase(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createPublicClient: () => ({ from: mocks.publicFrom, rpc: mocks.publicRpc }),
  createClient: async () => ({
    from: mocks.serverFrom,
    rpc: mocks.serverRpc,
    auth: { getUser: mocks.getUser },
  }),
}));
vi.mock("@/lib/admin/data/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/data/shared")>();
  return {
    ...actual,
    adminReadClient: async () => ({ from: mocks.adminFrom }),
  };
});

import { ReportActions } from "@/components/admin/report-actions";
import { ReportButton } from "@/components/reports/report-button";
import {
  setCompanyBlocked,
  setJobBlocked,
  setReviewHidden,
  verifyCompany,
} from "@/lib/actions/admin/moderation";
import { resolveReport } from "@/lib/actions/admin/reports";
import { submitReportAction } from "@/lib/actions/reports";
import { getAdminReports } from "@/lib/admin/data/reports";
import { getAdminReviews } from "@/lib/admin/data/reviews";
import {
  getSitemapCompanies,
  getCompanies,
  getCompanyById,
  isCompanyClaimable,
  getCompanyRating,
} from "@/lib/data/companies";

const VALID_COMPANY_ID = "11111111-2222-3333-4444-555555555555";
const VALID_REVIEW_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

function chainable(result: { data?: unknown; error?: unknown }) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const builder: Record<string, unknown> = {};
  for (const m of [
    "select",
    "eq",
    "in",
    "is",
    "ilike",
    "order",
    "limit",
    "range",
    "insert",
    "update",
  ]) {
    builder[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return builder;
    };
  }
  builder.maybeSingle = async () => ({
    data: result.data ?? null,
    error: result.error ?? null,
  });
  builder.then = (
    onFulfilled?: (v: unknown) => unknown,
    onRejected?: (e: unknown) => unknown,
  ) =>
    Promise.resolve({
      data: result.data ?? null,
      error: result.error ?? null,
    }).then(onFulfilled, onRejected);
  return { builder, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.hasSupabase.mockReturnValue(true);
});

afterEach(() => {
  cleanup();
});

describe("ReportButton + NextIntlClientProvider (uz/ru/en)", () => {
  it.each([
    ["uz", uz, "Shikoyat", "Spam yoki takroriy eʼlon"],
    ["ru", ru, "Пожаловаться", "Спам или повторные публикации"],
    ["en", en, "Report", "Spam or repeated postings"],
  ] as const)(
    "renders %s catalog without use-intl INVALID_KEY errors and submits a report",
    async (locale, messages, ctaLabel, spamLabel) => {
      mocks.getUser.mockResolvedValue({
        data: { user: { id: "00000000-0000-0000-0000-000000000099" } },
        error: null,
      });
      const insertChain = chainable({ data: null, error: null });
      mocks.serverFrom.mockReturnValue(insertChain.builder);

      const onError = vi.fn();
      render(
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          onError={onError}
        >
          <ReportButton targetType="company" targetId={VALID_COMPANY_ID} />
        </NextIntlClientProvider>,
      );

      expect(onError).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: /report|shikoyat|пожаловаться/i }));
      expect(screen.getByText(spamLabel)).toBeTruthy();
      expect(screen.getByText(ctaLabel)).toBeTruthy();
      expect(onError).not.toHaveBeenCalled();

      fireEvent.click(screen.getByLabelText(spamLabel));
      fireEvent.click(
        screen.getByRole("button", { name: messages.report.submit }),
      );

      await waitFor(() => {
        expect(screen.getByText(messages.report.sent)).toBeTruthy();
      });
      expect(onError).not.toHaveBeenCalled();
      cleanup();
    },
  );
});

describe("submitReportAction & resolveReport", () => {
  it("validates UUIDs, trims details, and treats duplicate open report (23505) as idempotent ok", async () => {
    const badForm = new FormData();
    badForm.set("targetType", "company");
    badForm.set("targetId", "not-a-uuid");
    badForm.set("reason", "scam");
    expect(await submitReportAction({}, badForm)).toEqual({ error: "invalid" });
    expect(mocks.serverFrom).not.toHaveBeenCalled();

    mocks.getUser.mockResolvedValue({
      data: { user: { id: "00000000-0000-0000-0000-000000000099" } },
      error: null,
    });
    const dupInsert = chainable({
      data: null,
      error: { code: "23505", message: "duplicate open report" },
    });
    mocks.serverFrom.mockReturnValue(dupInsert.builder);

    const dupForm = new FormData();
    dupForm.set("targetType", "company");
    dupForm.set("targetId", `  ${VALID_COMPANY_ID}  `);
    dupForm.set("reason", "scam");
    dupForm.set("details", "   ");
    expect(await submitReportAction({}, dupForm)).toEqual({ ok: true });
    expect(dupInsert.calls).toContainEqual({
      method: "insert",
      args: [
        {
          reporter_id: "00000000-0000-0000-0000-000000000099",
          target_type: "company",
          target_id: VALID_COMPANY_ID,
          reason: "scam",
          details: null,
        },
      ],
    });
  });

  it("revalidates localized /admin/reports routes on resolveReport and surfaces errors in ReportActions", async () => {
    mocks.serverRpc.mockResolvedValueOnce({ error: null });
    expect(await resolveReport(42, "reviewed", "  looks fine  ")).toEqual({
      ok: true,
    });
    expect(mocks.serverRpc).toHaveBeenCalledWith("admin_resolve_report", {
      p_report: 42,
      p_status: "reviewed",
      p_note: "looks fine",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/[locale]/admin/reports",
      "page",
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/uz/admin/reports");

    mocks.serverRpc.mockResolvedValueOnce({
      error: { message: "admin only" },
    });
    render(<ReportActions reportId={7} />);
    fireEvent.click(screen.getByRole("button", { name: "Rad etish" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("admin only");
    });
  });
});

describe("companies data readers & admin moderation cache invalidation", () => {
  it("only offers the ownership link for a positive public eligibility check", async () => {
    expect(await isCompanyClaimable("invalid")).toBe(false);
    expect(mocks.publicRpc).not.toHaveBeenCalled();
    mocks.publicRpc
      .mockResolvedValueOnce({ data: true })
      .mockResolvedValueOnce({ data: false })
      .mockResolvedValueOnce({ error: new Error("unavailable") });
    expect(await isCompanyClaimable(VALID_COMPANY_ID)).toBe(true);
    expect(mocks.publicRpc).toHaveBeenCalledWith("is_company_claimable", {
      p_company_id: VALID_COMPANY_ID,
    });
    expect(await isCompanyClaimable(VALID_COMPANY_ID)).toBe(false);
    expect(await isCompanyClaimable(VALID_COMPANY_ID)).toBe(false);
  });

  it("escapes ILIKE wildcards, filters blocked_at is null, skips invalid UUIDs, and uses public client", async () => {
    const companiesChain = chainable({
      data: [
        {
          id: VALID_COMPANY_ID,
          name: "100% Alpha_Co",
          slug: "alpha-co",
          is_verified: true,
        },
      ],
      error: null,
    });
    const jobsChain = chainable({
      data: [{ company_id: VALID_COMPANY_ID }],
      error: null,
    });
    mocks.publicFrom.mockImplementation((table: string) =>
      table === "companies" ? companiesChain.builder : jobsChain.builder,
    );

    const list = await getCompanies({ q: " 100%_\\test ", limit: 999 });
    expect(list).toHaveLength(1);
    expect(list[0].openJobs).toBe(1);
    expect(companiesChain.calls).toContainEqual({
      method: "is",
      args: ["blocked_at", null],
    });
    expect(companiesChain.calls).toContainEqual({
      method: "ilike",
      args: ["name", "%100\\%\\_\\\\test%"],
    });
    expect(companiesChain.calls).toContainEqual({
      method: "limit",
      args: [200],
    });

    // Malformed UUID short-circuits without hitting Supabase.
    mocks.publicFrom.mockClear();
    expect(await getCompanyById("not-a-uuid")).toBeNull();
    expect(await getCompanyRating("not-a-uuid")).toEqual({ avg: 0, count: 0 });
    expect(mocks.publicFrom).not.toHaveBeenCalled();

    // getSitemapCompanies uses createPublicClient + blocked_at is null (never createClient).
    const sitemapChain = chainable({
      data: [
        { id: VALID_COMPANY_ID, about: "Biz qurilish kompaniyasimiz" },
        { id: "c2", about: "   " },
        { id: "c3", about: null, import_is_source: true },
      ],
      error: null,
    });
    mocks.publicFrom.mockReturnValueOnce(sitemapChain.builder);
    expect(await getSitemapCompanies()).toEqual([
      { id: VALID_COMPANY_ID, hasAbout: true, isImportSource: false },
      { id: "c2", hasAbout: false, isImportSource: false },
      { id: "c3", hasAbout: false, isImportSource: true },
    ]);
    expect(sitemapChain.calls).toContainEqual({
      method: "is",
      args: ["blocked_at", null],
    });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("expires public cache tags immediately on admin moderation mutations and filters getAdminReviews by reviewId", async () => {
    mocks.serverRpc.mockResolvedValue({ error: null });

    const blockCo = new FormData();
    blockCo.set("locale", "uz");
    blockCo.set("id", VALID_COMPANY_ID);
    blockCo.set("blocked", "1");
    await setCompanyBlocked(blockCo);
    expect(mocks.updateTag).toHaveBeenCalledWith("companies");
    expect(mocks.updateTag).toHaveBeenCalledWith("jobs");
    expect(mocks.updateTag).toHaveBeenCalledWith("reviews");

    mocks.updateTag.mockClear();
    const hideRev = new FormData();
    hideRev.set("locale", "uz");
    hideRev.set("id", VALID_REVIEW_ID);
    hideRev.set("kind", "company");
    hideRev.set("hidden", "1");
    await setReviewHidden(hideRev);
    expect(mocks.updateTag).toHaveBeenCalledWith("reviews");
    expect(mocks.updateTag).toHaveBeenCalledWith("companies");

    mocks.updateTag.mockClear();
    const blockJob = new FormData();
    blockJob.set("locale", "uz");
    blockJob.set("id", VALID_COMPANY_ID);
    blockJob.set("blocked", "1");
    await setJobBlocked(blockJob);
    expect(mocks.updateTag).toHaveBeenCalledWith("jobs");

    mocks.updateTag.mockClear();
    const verifyCo = new FormData();
    verifyCo.set("locale", "uz");
    verifyCo.set("id", VALID_COMPANY_ID);
    verifyCo.set("method", "legal_entity");
    await verifyCompany(verifyCo);
    expect(mocks.updateTag).toHaveBeenCalledWith("companies");
    expect(mocks.updateTag).toHaveBeenCalledWith("jobs");

    const revChain = chainable({
      data: [
        {
          id: VALID_REVIEW_ID,
          rating: 2,
          body: "Reported review",
          hidden_at: null,
          created_at: "2026-12-04T00:00:00Z",
          companies: { name: "Alpha Co" },
          author: { full_name: "Bobur" },
        },
      ],
      error: null,
    });
    mocks.adminFrom.mockReturnValueOnce(revChain.builder);
    const filtered = await getAdminReviews("company", 1, VALID_REVIEW_ID);
    expect(filtered?.rows).toHaveLength(1);
    expect(revChain.calls).toContainEqual({
      method: "eq",
      args: ["id", VALID_REVIEW_ID],
    });
  });
});

describe("admin readers embed profiles through a named foreign key", () => {
  // content_reports and company_reviews each reference profiles twice
  // (reporter_id/resolved_by, author_id/hidden_by). A bare `profiles(...)`
  // embed is ambiguous (PGRST201), so the Reports and Reviews pages
  // rendered empty while the tables held rows.
  const selectOf = (calls: Array<{ method: string; args: unknown[] }>) =>
    String(calls.find((c) => c.method === "select")?.args[0] ?? "");

  it("reports name the reporter_id key", async () => {
    const chain = chainable({
      data: [
        {
          id: 7,
          target_type: "job",
          target_id: VALID_COMPANY_ID,
          reason: "spam",
          details: null,
          status: "open",
          admin_note: null,
          created_at: "2026-12-04T00:00:00Z",
          resolved_at: null,
          reporter_id: VALID_REVIEW_ID,
          reporter: { full_name: "Bobur" },
        },
      ],
      error: null,
    });
    mocks.adminFrom.mockReturnValueOnce(chain.builder);
    const page = await getAdminReports("all", 1);
    expect(selectOf(chain.calls)).toContain(
      "reporter:profiles!content_reports_reporter_id_fkey(full_name)",
    );
    expect(page?.rows[0]?.reporterName).toBe("Bobur");
  });

  it("company reviews name the author_id key", async () => {
    const chain = chainable({ data: [], error: null });
    mocks.adminFrom.mockReturnValueOnce(chain.builder);
    await getAdminReviews("company", 1);
    expect(selectOf(chain.calls)).toContain(
      "author:profiles!company_reviews_author_id_fkey(full_name)",
    );
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  requireAdmin: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/auth/user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/auth/require-admin", () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: mocks.rpc }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
  updateTag: mocks.updateTag,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href}>{children}</a>
  ),
}));

import CompanyClaimsPage, {
  dynamic,
} from "@/app/[locale]/admin/company-claims/page";
import { reviewCompanyClaim } from "@/lib/actions/admin/company-claims";
import { getCompanyClaims } from "@/lib/admin/data/company-claims";
import { adminNav } from "@/lib/admin/nav";

const claim = {
  id: "00000000-0000-0000-0000-000000000001",
  company_id: "00000000-0000-0000-0000-000000000002",
  company_name: "Sahro & Co",
  applicant_id: "00000000-0000-0000-0000-000000000003",
  applicant_name: "Malika",
  position_title: "Direktor",
  contact: "office@example.test",
  evidence: "https://example.test/company",
  status: "pending",
  created_at: "2026-05-03T00:00:00Z",
};
const admin = { id: "admin", app_metadata: { role: "admin" } };
const showPage = async (params: Record<string, string> = {}) => {
  render(
    await CompanyClaimsPage({
      params: Promise.resolve({ locale: "uz" }),
      searchParams: Promise.resolve(params),
    }),
  );
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue(admin);
  mocks.requireAdmin.mockResolvedValue({ userId: admin.id });
  mocks.rpc.mockResolvedValue({ data: [claim], error: null });
});
afterEach(cleanup);

describe("company ownership moderation", () => {
  it("uses the admin session, paginates and renders private proof as text", async () => {
    await showPage({ status: "toString", page: "2" });
    expect(dynamic).toBe("force-dynamic");
    expect(adminNav.flatMap((group) => group.items)).toContainEqual(
      expect.objectContaining({ href: "/admin/company-claims", enabled: true }),
    );
    expect(mocks.requireAdmin).toHaveBeenCalledWith("uz");
    expect(mocks.rpc).toHaveBeenCalledWith("admin_company_claims", {
      p_status: "pending",
      p_offset: 50,
    });
    expect(screen.getByText(claim.contact)).toBeInTheDocument();
    expect(screen.getByText(claim.evidence).closest("a")).toBeNull();
    expect(screen.getByText(claim.applicant_id)).toBeInTheDocument();
    expect(screen.getByText("Kompaniya va vakansiyalar")).toHaveAttribute(
      "href",
      `/companies/${claim.company_id}`,
    );
    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("href")).not.toContain(claim.contact);
    }
  });

  it("does not read, mutate or revalidate as a non-admin", async () => {
    mocks.user.mockResolvedValue({ user_metadata: { role: "admin" } });
    await expect(getCompanyClaims("pending", 1)).rejects.toThrow("admin only");
    expect((await reviewCompanyClaim(claim.id, true, "Tekshirildi")).ok).toBe(
      false,
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does not present an RPC failure as an empty queue or print private data", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: claim.contact } });
    await expect(getCompanyClaims("pending", 1)).rejects.toThrow(
      "company claims unavailable",
    );
    const result = await reviewCompanyClaim(claim.id, true, "Telefon orqali");
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(claim.contact);
  });

  it("prevents self-review in the page and handles a direct refusal by the RPC", async () => {
    mocks.requireAdmin.mockResolvedValue({ userId: claim.applicant_id });
    await showPage();
    expect(screen.queryByText("Egalikni tasdiqlash")).toBeNull();
    mocks.rpc.mockResolvedValue({ error: { message: "self_review" } });
    expect(
      await reviewCompanyClaim(claim.id, true, "Tekshirildi"),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("boshqa administrator"),
    });
    expect(mocks.updateTag).not.toHaveBeenCalled();
  });

  it("validates both outcomes before dispatch, even when called directly", async () => {
    for (const approve of [true, false]) {
      for (const note of ["", "   1234 ", "x".repeat(1001)]) {
        expect((await reviewCompanyClaim(claim.id, approve, note)).ok).toBe(
          false,
        );
      }
    }
    expect((await reviewCompanyClaim("bad", true, "Sabab")).ok).toBe(false);
    expect(
      (
        await reviewCompanyClaim(
          claim.id,
          "false" as unknown as boolean,
          "Sabab",
        )
      ).ok,
    ).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requires independent verification and confirmation before granting management", async () => {
    await showPage();
    fireEvent.click(screen.getByText("Egalikni tasdiqlash"));
    const submit = screen.getByText("Egalikni oʻtkazish");
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  Rasmiy telefon orqali  " },
    });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submit);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Ishonchingiz komilmi?"));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Egalik oʻtkazildi.",
    );
    expect(mocks.rpc).toHaveBeenLastCalledWith("review_company_claim", {
      p_claim_id: claim.id,
      p_approve: true,
      p_note: "Rasmiy telefon orqali",
    });
    expect(mocks.updateTag).toHaveBeenCalledWith("companies");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/[locale]/admin/company-claims",
      "page",
    );
  });

  it("keeps internal notes out of rejection reasons and handles a simultaneous decision", async () => {
    await showPage();
    fireEvent.click(screen.getByText("Egalikni tasdiqlash"));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Private note" },
    });
    fireEvent.click(screen.getByText("Bekor qilish"));
    fireEvent.click(screen.getByText("Rad etish"));
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getByText("Sababni yuborish")).toBeDisabled();
    mocks.rpc.mockResolvedValue({ error: { message: "claim_not_pending" } });
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Vakolat tasdiqlanmadi" },
    });
    fireEvent.click(screen.getByText("Sababni yuborish"));
    fireEvent.click(screen.getByText("Ishonchingiz komilmi?"));
    expect(await screen.findByRole("alert")).toHaveTextContent("navbatda yoʻq");
    expect(mocks.rpc).toHaveBeenLastCalledWith("review_company_claim", {
      p_claim_id: claim.id,
      p_approve: false,
      p_note: "Vakolat tasdiqlanmadi",
    });
    fireEvent.click(screen.getByText("Roʻyxatni yangilash"));
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it("shows a read-only decision history", async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        {
          ...claim,
          status: "approved",
          review_note: "Tekshirildi",
          reviewed_by: admin.id,
        },
      ],
    });
    await showPage({ status: "approved" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_company_claims", {
      p_status: "approved",
      p_offset: 0,
    });
    expect(screen.getByText("Tekshirildi")).toBeInTheDocument();
    expect(screen.queryByText("Egalikni tasdiqlash")).toBeNull();
  });
});

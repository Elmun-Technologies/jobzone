import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import EmployerOnboardingPage from "@/app/[locale]/employer/onboarding/page";
import { CompanyOnboarding } from "@/components/employer/company-onboarding";
import {
  requestCompanyClaim,
  lookupClaimCompanies,
  cancelCompanyClaim,
} from "@/lib/actions/company-claims";
import { createCompany } from "@/lib/actions/employer";
import messages from "../messages/uz.json";

const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  getCurrentUser: vi.fn(),
  getMyCompany: vi.fn(),
  refresh: vi.fn(),
  redirect: vi.fn((path: string): never => {
    throw new Error(path);
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: m.refresh }),
  redirect: m.redirect,
}));
vi.mock("@/i18n/navigation", () => ({ Link: "a" }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/lib/auth/user", () => ({ getCurrentUser: m.getCurrentUser }));
vi.mock("@/lib/data/employer", () => ({ getMyCompany: m.getMyCompany }));
vi.mock("@/lib/data/settings", () => ({ isListingPaymentRequired: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: await m.getCurrentUser() } }),
    },
    rpc: m.rpc,
    from: m.from,
  }),
}));

const company = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Orzu",
  headquarters: "Samarqand",
  website: "orzu.example",
  claimable: true,
  exact_match: true,
};
const claim = {
  id: "22222222-2222-4222-8222-222222222222",
  company_id: company.id,
  company_name: company.name,
  reason: null,
  status: "pending" as const,
};
const next = "/uz/employer/jobs/new?ref=cover";
const text = messages.companyClaim;
const create = () =>
  screen.getByRole("button", { name: messages.employer.createCompany });
const change = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
function page(searchParams: Record<string, string>) {
  return EmployerOnboardingPage({
    params: Promise.resolve({ locale: "uz" }),
    searchParams: Promise.resolve(searchParams),
  });
}
function mount(child: React.ReactNode) {
  render(
    <NextIntlClientProvider locale="uz" messages={messages}>
      {child}
    </NextIntlClientProvider>,
  );
}
function setupCompanyInsert(error: unknown = null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null }),
    insert: vi.fn().mockResolvedValue({ error }),
    update: vi.fn().mockReturnThis(),
  };
  m.from.mockReturnValue(query);
  return query;
}
function createForm() {
  const form = new FormData();
  form.set("name", company.name);
  form.set("next", next);
  return form;
}
beforeEach(() => {
  vi.clearAllMocks();
  m.rpc.mockReset();
  m.getCurrentUser.mockResolvedValue({ id: "applicant" });
  m.getMyCompany.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("preserves claim and return route through sign-in, then continues after approval", async () => {
  m.getCurrentUser.mockResolvedValueOnce(null);
  const back = `/uz/employer/onboarding?claim=${company.id}&next=${encodeURIComponent(next)}`;
  await expect(page({ claim: company.id, next })).rejects.toThrow(
    `/uz/sign-in?next=${encodeURIComponent(back)}`,
  );
  m.getMyCompany.mockResolvedValueOnce(company);
  await expect(page({ next })).rejects.toThrow(next);
  expect(m.rpc).not.toHaveBeenCalled();
});

it("debounces lookup, prevents a duplicate, and retains company details on back", async () => {
  vi.useFakeTimers();
  m.rpc.mockResolvedValue({ data: [company] });
  mount(
    <CompanyOnboarding next={next} loadFailed={false} unavailable={false} />,
  );
  change(messages.employer.companyAbout, "Our story");
  change(/Kompaniya nomi/, "Or");
  change(/Kompaniya nomi/, "Orzu");
  expect(create()).toBeDisabled();
  expect(m.rpc).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(400));
  expect(m.rpc).toHaveBeenCalledTimes(1);
  expect(m.rpc).toHaveBeenCalledWith("find_claim_companies", {
    p_name: "Orzu",
  });
  expect(screen.getByText(text.question)).toBeInTheDocument();
  expect(create()).toBeDisabled();
  fireEvent.click(screen.getByText(text.claim));
  expect(screen.getByText(text.privacy)).toBeInTheDocument();
  fireEvent.click(screen.getByText(text.back));
  expect(screen.getByLabelText(messages.employer.companyAbout)).toHaveValue(
    "Our story",
  );
  m.rpc.mockResolvedValueOnce({ data: [{ ...company, exact_match: false }] });
  change(/Kompaniya nomi/, "Orz");
  await act(() => vi.advanceTimersByTimeAsync(400));
  expect(create()).toBeEnabled();
});

it("opens a preselected company and keeps entered evidence on a rejected write", async () => {
  m.rpc
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [company] })
    .mockResolvedValueOnce({ error: { message: "company_already_owned" } });
  mount(await page({ claim: company.id, next }));
  expect(m.rpc).toHaveBeenCalledWith("find_claim_companies", {
    p_company_id: company.id,
  });
  change(text.position, " Director ");
  change(text.contact, " user@orzu.example ");
  change(text.evidence, " https://orzu.example/team ");
  fireEvent.click(screen.getByText(text.submit));
  expect(await screen.findByRole("alert")).toHaveTextContent(text.owned);
  expect(m.rpc).toHaveBeenCalledWith("request_company_claim", {
    p_company_id: company.id,
    p_position: "Director",
    p_contact: "user@orzu.example",
    p_evidence: "https://orzu.example/team",
  });
  expect(screen.getByLabelText(text.evidence)).toHaveValue(
    " https://orzu.example/team ",
  );
  expect(m.from).not.toHaveBeenCalled();
});

it("shows the pending claim, blocks creation and withdraws through the applicant RPC", async () => {
  m.rpc.mockResolvedValueOnce({ data: null, error: null });
  mount(
    <CompanyOnboarding claim={claim} loadFailed={false} unavailable={false} />,
  );
  expect(screen.getByRole("status")).toHaveTextContent(text.pending);
  expect(screen.queryByText(messages.employer.createCompany)).toBeNull();
  fireEvent.click(screen.getByText(text.cancel));
  await waitFor(() => expect(m.refresh).toHaveBeenCalled());
  expect(m.rpc).toHaveBeenCalledWith("cancel_company_claim", {
    p_claim_id: claim.id,
  });
});

it("shows a private rejection reason and rechecks availability on retry", async () => {
  m.rpc.mockResolvedValueOnce({ data: [company] });
  mount(
    <CompanyOnboarding
      claim={{ ...claim, status: "rejected", reason: "Confirm work email" }}
      loadFailed={false}
      unavailable={false}
    />,
  );
  expect(screen.getByText("Confirm work email")).toBeInTheDocument();
  fireEvent.click(screen.getByText(text.retry));
  expect(await screen.findByText(text.submit)).toBeInTheDocument();
  expect(m.rpc).toHaveBeenCalledWith("find_claim_companies", {
    p_company_id: company.id,
  });
});

it("requires authentication for each applicant action and rejects incomplete evidence", async () => {
  m.getCurrentUser.mockResolvedValue(null);
  expect(await lookupClaimCompanies({ name: "Orzu" })).toBeNull();
  expect(await requestCompanyClaim(new FormData())).toBe("signedOut");
  expect(await cancelCompanyClaim(claim.id)).toBe("signedOut");
  m.getCurrentUser.mockResolvedValue({ id: "applicant" });
  expect(await requestCompanyClaim(new FormData())).toBe("invalid");
  expect(m.rpc).not.toHaveBeenCalled();
});

it.each([true, false])(
  "rechecks exact names in createCompany when claimable=%s",
  async (claimable) => {
    const query = setupCompanyInsert();
    m.rpc.mockResolvedValueOnce({ data: [{ ...company, claimable }] });
    expect(await createCompany({}, createForm())).toEqual({
      error: claimable ? "required" : "owned",
    });
    expect(query.insert).not.toHaveBeenCalled();
    expect(query.update).not.toHaveBeenCalled();
  },
);

it("creates a different company and keeps the caller's next route", async () => {
  const query = setupCompanyInsert();
  m.rpc.mockResolvedValueOnce({ data: [] });
  await expect(createCompany({}, createForm())).rejects.toThrow(next);
  expect(query.insert).toHaveBeenCalledWith(
    expect.objectContaining({ owner_id: "applicant", name: company.name }),
  );
  expect(query.update).toHaveBeenCalledWith({ role: "employer" });
});

it("does not elevate an applicant after a uniqueness collision", async () => {
  const query = setupCompanyInsert({ code: "23505" });
  m.rpc.mockResolvedValueOnce({ data: [] });
  expect(await createCompany({}, createForm())).toEqual({ error: "duplicate" });
  expect(query.update).not.toHaveBeenCalled();
});

it("tells an owner of another company why, instead of opening their dashboard", async () => {
  m.getCurrentUser.mockResolvedValue({ id: "owner" });
  m.getMyCompany.mockResolvedValue({ name: "Boshqa" });
  mount(await page({ claim: company.id }));
  expect(screen.getByRole("heading")).toHaveTextContent("haveCompany");
  expect(screen.getByText("toCabinet")).toHaveAttribute("href", "/employer");
  // Without a claim the page has nothing to say to them.
  await expect(page({})).rejects.toThrow("/uz/employer");
});

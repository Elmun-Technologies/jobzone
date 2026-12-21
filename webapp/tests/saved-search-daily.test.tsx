import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  push: vi.fn(),
  toast: vi.fn(),
  getUser: vi.fn(),
  insert: vi.fn(),
  order: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async () => (key: string) => key,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/uz/jobs",
  useRouter: () => ({ push: mocks.push }),
  useSearchParams: () => mocks.params,
}));
vi.mock("@/i18n/navigation", () => ({ Link: "a", useRouter: () => ({}) }));
vi.mock("@/lib/auth/user", () => ({
  getCurrentUser: async () => ({ id: "me" }),
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => mocks,
  }),
}));
vi.mock("@/components/ui/toast", () => ({ toast: mocks.toast }));
vi.mock("@/lib/sound", () => ({
  playSuccess: vi.fn(),
  primeFeedback: vi.fn(),
}));

import SavedSearchesPage from "@/app/[locale]/account/saved-searches/page";
import { SaveSearchButton } from "@/components/jobs/save-search-button";
import { saveSearch } from "@/lib/actions/saved-search";

beforeEach(() => {
  mocks.params = new URLSearchParams("q=Oshpaz&city=Buxoro");
  mocks.getUser.mockResolvedValue({ data: { user: { id: "me" } } });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.select.mockReturnValue(mocks);
  mocks.eq.mockReturnValue(mocks);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function clickSave() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "save" }));
  });
}

describe("daily-pay saved searches", () => {
  it("re-arms for an explicit pay=daily and omits the column for ordinary searches on legacy databases", async () => {
    const ui = render(<SaveSearchButton />);
    await clickSave();
    const normal = {
      profile_id: "me",
      name: "Oshpaz",
      keywords: "Oshpaz",
      city: "Buxoro",
    };
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith(normal);
    for (const pay of ["DAILY", "day", "hourly", "true"]) {
      mocks.params.set("pay", pay);
      ui.rerender(<SaveSearchButton />);
      expect(screen.getByRole("button", { name: "saved" })).toBeDisabled();
    }
    mocks.params.set("pay", "daily");
    ui.rerender(<SaveSearchButton />);
    await clickSave();
    expect(mocks.insert).toHaveBeenLastCalledWith({
      ...normal,
      daily_pay: true,
    });
    expect(screen.getByRole("button", { name: "saved" })).toBeDisabled();
  });

  it("never broadens a daily search when the server lacks daily_pay", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.insert.mockResolvedValueOnce({
      error: { code: "PGRST204", message: "Missing daily_pay column" },
    });
    mocks.params = new URLSearchParams("city=Buxoro&pay=daily");
    render(<SaveSearchButton />);
    await clickSave();
    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith({
      profile_id: "me",
      name: "Buxoro",
      keywords: null,
      city: "Buxoro",
      daily_pay: true,
    });
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "error",
      variant: "error",
    });
    expect(screen.getByRole("button", { name: "save" })).toBeEnabled();
  });

  it("still requires a literal keyword, category or city on both sides", async () => {
    mocks.params = new URLSearchParams("q=%25__&pay=daily");
    render(<SaveSearchButton />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(
      await saveSearch({
        locale: "uz",
        name: "Daily",
        keywords: "%__",
        dailyPay: true,
      }),
    ).toEqual({ error: true });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("keeps the mode and encoded keyword on return from sign-in", async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null } });
    mocks.params = new URLSearchParams({ q: "C++", pay: "daily" });
    render(<SaveSearchButton />);
    await clickSave();
    expect(mocks.push).toHaveBeenCalledWith(
      "/uz/sign-in?next=" + encodeURIComponent("/uz/jobs?q=C%2B%2B&pay=daily"),
    );
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("marks daily rows and restores the same filter from both links, without changing legacy links", async () => {
    mocks.order.mockResolvedValueOnce({
      data: [
        {
          id: "1",
          name: "Dev",
          keywords: "C++",
          city: "Toshkent",
          daily_pay: true,
        },
        { id: "2", name: "Driver", keywords: "Driver", city: null },
      ],
    });
    render(
      await SavedSearchesPage({ params: Promise.resolve({ locale: "uz" }) }),
    );
    expect(mocks.eq).toHaveBeenCalledWith("profile_id", "me");
    expect(screen.getByText("daily · C++ · Toshkent")).toBeInTheDocument();
    const daily = "/jobs?q=C%2B%2B&city=Toshkent&pay=daily";
    const ordinary = "/jobs?q=Driver";
    expect(
      screen.getAllByRole("link").map((a) => a.getAttribute("href")),
    ).toEqual([daily, daily, ordinary, ordinary]);
  });
});

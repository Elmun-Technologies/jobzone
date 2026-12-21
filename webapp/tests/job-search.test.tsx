import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomeSearch } from "@/components/home/home-search";
import { JobFilters } from "@/components/jobs/job-filters";
import { JobToolbar } from "@/components/jobs/job-toolbar";
import { JobPayTabs } from "@/components/jobs/job-pay-tabs";
import {
  forgetKeywords,
  jobsHref,
  recentKeywords,
  relaxedSearchLinks,
  rememberKeyword,
  searchChoices,
} from "@/lib/job-search";
import uz from "../messages/uz.json";

vi.mock("@/i18n/navigation", () => ({ Link: "a" }));
const router = { push: vi.fn(), replace: vi.fn() };
let search = "";
let userId: string | null = null;
vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => ({ userId, signedIn: Boolean(userId) }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/uz/jobs",
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => router,
}));
vi.mock("@/lib/home-point", () => ({
  useHomePoint: () => ({ urlPoint: null }),
}));
vi.mock("@/components/jobs/save-search-button", () => ({
  SaveSearchButton: () => null,
}));
vi.mock("@/components/commute/home-point-button", () => ({
  HomePointButton: () => null,
}));

const categories = [
  { id: "1", slug: "construction", name: "Construction", count: 3 },
];
const titles = ["Oʻqituvchi", "Yuk mashinasi haydovchisi"];
function renderSearch(
  children: React.ReactNode = (
    <JobToolbar categories={categories} titles={titles} />
  ),
) {
  return render(
    <NextIntlClientProvider locale="uz" messages={uz}>
      {children}
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  search = "";
  userId = null;
});

describe("job keyword suggestions", () => {
  it("supports Uzbek script variants, category translations and actual job titles without duplicate labels", () => {
    expect(
      searchChoices("Ўқитувчи", "uz", [], [], titles, ["O'qituvchi"]),
    ).toEqual([{ kind: "title", label: titles[0], value: titles[0] }]);
    expect(searchChoices("Сотувч", "uz", [], [], [], [])[0]).toMatchObject({
      kind: "profession",
      label: "Sotuvchi",
    });
    expect(
      searchChoices("qurilish", "ru", [], categories, [], [])[0],
    ).toMatchObject({
      kind: "category",
      label: "Строительство",
      value: "Construction",
    });
    expect(
      searchChoices("строи", "en", [], categories, [], [])[0],
    ).toMatchObject({ label: "Construction" });
    expect(
      searchChoices(
        "qurilish",
        "en",
        [],
        [{ ...categories[0], count: 0 }],
        [],
        [],
      ),
    ).toEqual([]);
  });
  it("waits until selection and submits the translated category with existing facets intact", () => {
    search = "q=old&view=grid&salaryMin=100&verified=1";
    renderSearch();
    const input = screen.getByRole("combobox", { name: uz.jobs.search });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Quril" } });
    expect(router.replace).not.toHaveBeenCalled();
    expect(recentKeywords()).toEqual([]);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const selected = screen.getByRole("option", { name: /Qurilish Soha/ });
    expect(input).toHaveAttribute("aria-activedescendant", selected.id);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(router.replace).toHaveBeenCalledWith(
      "/uz/jobs?view=grid&salaryMin=100&verified=1&category=Construction",
    );
    expect(screen.queryByRole("listbox")).toBeNull();
  });
  it("submits only the final keyword, keeping region, category, sorting and display mode", () => {
    search = "view=grid&region=Andijon&category=Design&sort=salary";
    renderSearch();
    const input = screen.getByRole("combobox", { name: uz.jobs.search });
    fireEvent.change(input, { target: { value: "Pro" } });
    fireEvent.change(input, { target: { value: "  Product & UX  " } });
    expect(recentKeywords()).toEqual([]);
    fireEvent.submit(screen.getByRole("search"));
    expect(recentKeywords()).toEqual(["Product & UX"]);
    expect(router.replace).toHaveBeenCalledWith(
      "/uz/jobs?view=grid&region=Andijon&category=Design&sort=salary&q=Product+%26+UX",
    );
  });
  it("preserves the selected home region when choosing a job title", () => {
    renderSearch(<HomeSearch categories={categories} titles={titles} />);
    fireEvent.click(
      screen.getByRole("combobox", { name: uz.home.regionLabel }),
    );
    fireEvent.click(screen.getByRole("option", { name: "Andijon" }));
    const input = screen.getByRole("combobox", {
      name: uz.home.searchPlaceholder,
    });
    fireEvent.change(input, { target: { value: "ўқит" } });
    fireEvent.click(screen.getByRole("option", { name: /Oʻqituvchi/ }));
    expect(router.push).toHaveBeenCalledWith(
      "/uz/jobs?q=O%CA%BBqituvchi&region=Andijon",
    );
    expect(recentKeywords()).toEqual([titles[0]]);
  });
});

describe("recent searches stay on this device", () => {
  it("shows history only during interaction, supports keyboard removal, clear and Escape", () => {
    rememberKeyword("Birinchi");
    rememberKeyword("Ikkinchi");
    renderSearch();
    expect(screen.queryByText("Birinchi")).toBeNull();
    const input = screen.getByRole("combobox", { name: uz.jobs.search });
    fireEvent.focus(input);
    expect(screen.getByText("Birinchi")).toBeVisible();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Delete" });
    expect(recentKeywords()).toEqual(["Birinchi"]);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByText("Birinchi")).toBeNull();
    expect(input).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.click(
      screen.getByRole("button", { name: uz.jobSearch.clearAll }),
    );
    expect(recentKeywords()).toEqual([]);
    expect(router.replace).not.toHaveBeenCalled();
  });
  it("bounds, normalizes, rejects sensitive values and removes one match", () => {
    for (let i = 0; i < 10; i++) rememberKeyword(`Job ${i}`);
    rememberKeyword("   Ўқитувчи    ");
    rememberKeyword("O'qituvchi");
    for (const word of [
      "+998 90 123 45 67",
      "first@company.uz",
      "www.company.uz",
      "41.302,69.23",
      "x".repeat(81),
      " ",
    ])
      rememberKeyword(word);
    expect(recentKeywords()).toEqual([
      "O'qituvchi",
      "Job 9",
      "Job 8",
      "Job 7",
      "Job 6",
      "Job 5",
      "Job 4",
      "Job 3",
    ]);
    expect(forgetKeywords("Job 6")).not.toContain("Job 6");
  });
  it("never reads or updates another account's searches, even if the account changes mid-search", () => {
    rememberKeyword("Guest keyword");
    rememberKeyword("First account", "one");
    rememberKeyword("Second account", "two");
    rememberKeyword("Not resolved", null);
    expect(recentKeywords(null)).toEqual([]);
    userId = "one";
    const { rerender } = renderSearch();
    const input = screen.getByRole("combobox", { name: uz.jobs.search });
    fireEvent.focus(input);
    expect(screen.getByText("First account")).toBeVisible();
    userId = "two";
    rerender(
      <NextIntlClientProvider locale="uz" messages={uz}>
        <JobToolbar categories={categories} titles={titles} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText("First account")).toBeNull();
    fireEvent.click(input);
    expect(screen.getByText("Second account")).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: uz.jobSearch.clearAll }),
    );
    expect(recentKeywords("two")).toEqual([]);
    expect(recentKeywords("one")).toEqual(["First account"]);
    expect(recentKeywords()).toEqual(["Guest keyword"]);
  });
  it("tolerates malformed or unavailable storage", () => {
    localStorage.setItem("yolla.job-search.v1", "malformed");
    expect(recentKeywords()).toEqual([]);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw Error("disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw Error("disabled");
    });
    expect(() => rememberKeyword("Kassir")).not.toThrow();
    expect(recentKeywords()).toEqual([]);
  });
});

describe("jobs filter and empty-state links", () => {
  it("distinguishes the local default from an explicit newest-first sort without leaking the area into URLs", () => {
    search = "q=Usta&view=grid";
    const { rerender } = renderSearch(<JobToolbar localEnabled />);
    const sort = screen.getByRole("combobox", { name: uz.jobs.sort });
    expect(sort).toHaveDisplayValue(uz.localArea.sortLocal);
    fireEvent.change(sort, { target: { value: "recent" } });
    expect(router.replace).toHaveBeenCalledWith(
      "/uz/jobs?q=Usta&view=grid&sort=recent",
    );
    search += "&sort=recent";
    rerender(
      <NextIntlClientProvider locale="uz" messages={uz}>
        <JobToolbar localEnabled />
      </NextIntlClientProvider>,
    );
    expect(sort).toHaveDisplayValue(uz.jobs.sortNewest);
    fireEvent.change(sort, { target: { value: "" } });
    expect(router.replace).toHaveBeenLastCalledWith(
      "/uz/jobs?q=Usta&view=grid",
    );
  });
  it("clears individual filters without clearing unrelated keywords or view", () => {
    search =
      "q=payvandchi&category=Construction&view=grid&salaryMin=800&currency=USD";
    renderSearch(<JobFilters categories={categories} />);
    fireEvent.click(screen.getByRole("button", { name: /«Qurilish»/ }));
    expect(router.replace).toHaveBeenCalledWith(
      "/uz/jobs?q=payvandchi&view=grid&salaryMin=800&currency=USD",
    );
    fireEvent.click(screen.getByRole("button", { name: uz.jobs.clear }));
    expect(router.replace).toHaveBeenCalledWith(
      "/uz/jobs?q=payvandchi&view=grid",
    );
  });
  it("drops unused coordinates and pagination but keeps a point when radius or nearest still need it", () => {
    const initial = "near=41.31,69.28&r=5&page=3&offset=20";
    expect(jobsHref("/jobs", initial, { r: "" })).toBe("/jobs");
    expect(jobsHref("/jobs", initial, { sort: "salary" })).toBe(
      "/jobs?near=41.31%2C69.28&r=5&sort=salary",
    );
    expect(jobsHref("/jobs", initial, { r: "", sort: "nearest" })).toBe(
      "/jobs?near=41.31%2C69.28&sort=nearest",
    );
  });
  it("offers wider location, salary reset, keywords or all, and retains grid mode", () => {
    const links = relaxedSearchLinks(
      "q=Kassir&region=Andijon&salaryMin=100&currency=USD&view=grid&sort=nearest&near=41.31,69.28&r=5",
    );
    expect(links).toEqual([
      {
        label: "wider",
        href: "/jobs?q=Kassir&salaryMin=100&currency=USD&view=grid",
      },
      {
        label: "anySalary",
        href: "/jobs?q=Kassir&region=Andijon&view=grid&sort=nearest&near=41.31%2C69.28&r=5",
      },
      { label: "keywordsOnly", href: "/jobs?view=grid&q=Kassir" },
      { label: "allJobs", href: "/jobs?view=grid" },
    ]);
    expect(relaxedSearchLinks("q=Kassir")).toEqual([
      { label: "allJobs", href: "/jobs" },
    ]);
  });
});

describe("daily jobs navigation", () => {
  it("preserves search and location but resets the pay threshold on switching", () => {
    search = "q=Oshpaz&city=Buxoro&salaryMin=150000&pay=daily";
    renderSearch(<JobPayTabs daily />);
    const tab = (name: string) => screen.getByRole("link", { name });
    expect(tab(uz.explore.map.daily).getAttribute("aria-current")).toBe("page");
    expect(tab(uz.explore.map.daily).getAttribute("href")).toContain(
      "salaryMin=150000",
    );
    expect(tab(uz.explore.map.regular).getAttribute("href")).toMatch(
      /\/jobs\?q=Oshpaz&city=Buxoro$/,
    );
    expect(tab(uz.nav.mapLong).getAttribute("href")).toContain(
      "/explore?pay=daily",
    );
    expect(
      screen.getByText(uz.explore.map.dailyNote, { exact: false }),
    ).toBeTruthy();
  });
  it("never silently changes the pay period when relaxing an empty search", () => {
    const links = relaxedSearchLinks(
      "pay=daily&q=Oshpaz&city=Buxoro&salaryMin=150000",
    );
    expect(links.length).toBeGreaterThan(1);
    for (const { href } of links)
      expect(
        new URL(href, "https://example.test").searchParams.get("pay"),
      ).toBe("daily");
    expect(links.at(-1)?.href).toBe("/jobs?pay=daily");
  });
});

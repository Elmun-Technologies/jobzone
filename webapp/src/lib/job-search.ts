import { categoryLabel } from "@/lib/category-label";
import type { CategoryWithCount } from "@/lib/data/categories";
import { suggestProfessions } from "@/lib/professions";
import { foldJobSearch } from "@/lib/search-term";

const HISTORY_KEY = "yolla.job-search.v1";
const GUEST = "guest";

function historyKey(owner: string) {
  return owner === GUEST ? HISTORY_KEY : `${HISTORY_KEY}.${owner}`;
}
const MAX_RECENT = 8;
const MAX_LENGTH = 80;

function normalize(text: string) {
  return foldJobSearch(text).trim().replace(/\s+/g, " ");
}

// Keep only short submitted job keywords. Don't persist contact details,
// coordinates, whole URLs or the visitor's location and filter parameters.
function canStore(text: unknown): text is string {
  return (
    typeof text === "string" &&
    !!text.trim() &&
    text.length <= MAX_LENGTH &&
    !/[@:/\\]|www\.|\.[a-z]{2,}\b|[\r\n]/i.test(text) &&
    text.replace(/[^\p{Nd}]/gu, "").length < 5
  );
}

export function recentKeywords(owner: string | null = GUEST): string[] {
  if (!owner) return [];
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(historyKey(owner)) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter(canStore).slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function persist(words: string[], owner: string) {
  try {
    if (words.length)
      localStorage.setItem(historyKey(owner), JSON.stringify(words));
    else localStorage.removeItem(historyKey(owner));
  } catch {
    // Local storage may be disabled. Search still works.
  }
}

export function rememberKeyword(text: string, owner: string | null = GUEST) {
  if (!owner) return;
  const word = text.trim().replace(/\s+/g, " ");
  if (!canStore(word)) return;
  const rest = recentKeywords(owner).filter(
    (item) => normalize(item) !== normalize(word),
  );
  persist([word, ...rest].slice(0, MAX_RECENT), owner);
}

export function forgetKeywords(
  word?: string,
  owner: string | null = GUEST,
): string[] {
  if (!owner) return [];
  const rest = word
    ? recentKeywords(owner).filter((item) => item !== word)
    : [];
  persist(rest, owner);
  return rest;
}

export type SearchChoice = {
  kind: "recent" | "title" | "category" | "profession";
  label: string;
  // Categories display a translated name but query the original stored name.
  value: string;
};

export function searchChoices(
  input: string,
  locale: string,
  recent: string[],
  categories: CategoryWithCount[],
  titles: string[],
  examples: string[],
): SearchChoice[] {
  const needle = normalize(input);
  const choices: SearchChoice[] = [];
  const seen = new Set<string>();
  function add(choice: SearchChoice, aliases: string[] = []) {
    const key = normalize(choice.label);
    if (!key || seen.has(key)) return;
    if (
      !key.includes(needle) &&
      !aliases.some((alias) => normalize(alias).includes(needle))
    )
      return;
    seen.add(key);
    choices.push(choice);
  }
  for (const value of recent) add({ kind: "recent", label: value, value });
  for (const category of categories) {
    if (category.count < 1) continue;
    add(
      {
        kind: "category",
        label: categoryLabel(locale, category),
        value: category.name,
      },
      [
        category.name,
        ...["uz", "en", "ru"].map((lang) => categoryLabel(lang, category)),
      ],
    );
  }
  for (const title of titles) {
    const value = title.trim();
    if (value.length <= MAX_LENGTH) add({ kind: "title", label: value, value });
  }
  for (const value of [...examples, ...suggestProfessions(needle)]) {
    add({ kind: "profession", label: value, value });
  }
  // Preserve the feed order and history recency within each match group.
  if (needle) {
    const rank = ({ label }: SearchChoice) =>
      normalize(label) === needle
        ? 0
        : normalize(label).startsWith(needle)
          ? 1
          : 2;
    return choices.sort((a, b) => rank(a) - rank(b)).slice(0, 8);
  }
  const take = (kind: SearchChoice["kind"], limit: number) =>
    choices.filter((item) => item.kind === kind).slice(0, limit);
  return [
    ...take("recent", MAX_RECENT),
    ...take("category", 2),
    ...take("title", 2),
    ...take("profession", 2),
  ].slice(0, 8);
}

/** Build local search URLs from a patch. Keep unrelated facets and display
 * settings, but never keep an unused copy of the user's home coordinates. */
export function jobsHref(
  path: string,
  search: string,
  patch: Record<string, string>,
) {
  const next = new URLSearchParams(search);
  for (const [key, value] of Object.entries(patch)) {
    if (value.trim()) next.set(key, value.trim());
    else next.delete(key);
  }
  if (!next.get("r") && next.get("sort") !== "nearest") next.delete("near");
  next.delete("page");
  next.delete("offset");
  const qs = next.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Offer distinct, less restrictive alternatives. Nearest is also a
 * geographic constraint in the feed, even without an explicit radius. */
export function relaxedSearchLinks(search: string) {
  const current = new URLSearchParams(search);
  const view = current.get("view") === "grid" ? "grid" : "";
  const sort = ["salary", "recent"].includes(current.get("sort") ?? "")
    ? (current.get("sort") ?? "")
    : "";
  const q = current.get("q")?.trim() ?? "";
  const pay = current.get("pay") === "daily" ? "daily" : "";
  const all = jobsHref("/jobs", "", { view, sort, pay });
  type Label = "wider" | "anySalary" | "keywordsOnly" | "allJobs";
  const links: { href: string; label: Label }[] = [];
  const seen = new Set<string>();
  function add(href: string, label: Label) {
    const params = new URLSearchParams(href.split("?")[1]);
    params.sort();
    const canonical = params.toString();
    if (seen.has(canonical)) return;
    seen.add(canonical);
    links.push({ href, label });
  }
  if (
    current.get("region") ||
    current.get("city") ||
    current.get("r") ||
    current.get("sort") === "nearest"
  ) {
    add(
      jobsHref("/jobs", search, {
        region: "",
        city: "",
        near: "",
        r: "",
        sort,
      }),
      "wider",
    );
  }
  if (current.get("salaryMin") || current.get("salaryShown") === "1") {
    add(
      jobsHref("/jobs", search, {
        salaryMin: "",
        currency: "",
        salaryShown: "",
      }),
      "anySalary",
    );
  }
  if (
    q &&
    [...current.keys()].some(
      (key) => !["q", "sort", "view", "currency", "near", "pay"].includes(key),
    )
  ) {
    add(jobsHref("/jobs", "", { view, sort, q, pay }), "keywordsOnly");
  }
  add(all, "allJobs");
  return links;
}

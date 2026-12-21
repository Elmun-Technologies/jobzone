"use client";

import { LayoutGrid, List, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  AnimatedSearchInput,
  useSearchHistoryOwner,
} from "@/components/ui/animated-search-input";
import { encodePoint } from "@/lib/commute";
import type { CategoryWithCount } from "@/lib/data/categories";
import { jobsHref, rememberKeyword } from "@/lib/job-search";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";

import { SaveSearchButton } from "./save-search-button";

/** Search box + sort selector + list/grid view toggle for the jobs page. */
export function JobToolbar({
  categories = [],
  titles = [],
  localEnabled = false,
}: {
  categories?: CategoryWithCount[];
  titles?: string[];
  localEnabled?: boolean;
}) {
  const t = useTranslations("jobs");
  const tc = useTranslations("common");
  const tm = useTranslations("commute");
  const ta = useTranslations("localArea");
  const { urlPoint } = useHomePoint();
  const router = useRouter();
  const owner = useSearchHistoryOwner();
  const pathname = usePathname();
  const params = useSearchParams();

  function update(patch: Record<string, string>) {
    router.replace(jobsHref(pathname, params.toString(), patch));
  }

  function keyword(q: string) {
    rememberKeyword(q, owner);
    update({ q });
  }

  function onSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = (
      new FormData(event.currentTarget).get("q")?.toString() ?? ""
    ).trim();
    keyword(q);
  }

  const currentQ = params.get("q") ?? "";
  const sort = params.get("sort") ?? "";
  const view = params.get("view") === "grid" ? "grid" : "list";

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <form
        role="search"
        onSubmit={onSearch}
        className="bg-muted focus-within:ring-ring flex min-w-0 flex-1 items-center gap-2 rounded-full p-1.5 focus-within:ring-2"
      >
        <Search className="text-muted-foreground ml-2 size-5 shrink-0" />
        <AnimatedSearchInput
          key={currentQ}
          name="q"
          defaultValue={currentQ}
          examples={tc.raw("searchExamples") as string[]}
          ariaLabel={t("search")}
          categories={categories}
          titles={titles}
          onPick={(choice) =>
            choice.kind === "category"
              ? update({ category: choice.value, q: "" })
              : keyword(choice.value)
          }
          onClear={() => {
            if (currentQ) update({ q: "" });
          }}
          className="text-foreground placeholder:text-muted-foreground h-10 w-full bg-transparent px-1 outline-none"
        />
        <button
          type="submit"
          className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background hover:bg-ink/85 dark:hover:bg-foreground/85 shrink-0 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors"
        >
          {t("search")}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:w-full max-sm:[&>button]:justify-center">
        <SaveSearchButton />
        <select
          value={!localEnabled && sort === "recent" ? "" : sort}
          onChange={(e) => {
            const sort = e.target.value;
            // "Nearest" carries the coarse home point in the URL (the
            // server ranks by it); other sorts leave a radius's point alone.
            if (sort === "nearest" && urlPoint)
              update({ sort, near: encodePoint(urlPoint) });
            else update({ sort });
          }}
          aria-label={t("sort")}
          className="border-border bg-card text-foreground focus-visible:ring-ring h-11 min-w-24 flex-1 truncate rounded-full border px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none lg:flex-none"
        >
          {localEnabled && <option value="">{ta("sortLocal")}</option>}
          <option value={localEnabled ? "recent" : ""}>
            {t("sortNewest")}
          </option>
          <option value="salary">{t("sortSalary")}</option>
          {urlPoint || params.get("sort") === "nearest" ? (
            <option value="nearest">{tm("sortNearest")}</option>
          ) : null}
        </select>

        <div className="border-border flex items-center rounded-full border p-0.5">
          <button
            type="button"
            onClick={() => update({ view: "" })}
            aria-pressed={view === "list"}
            aria-label={t("viewList")}
            className={cn(
              "inline-flex size-10 items-center justify-center rounded-full transition-colors",
              view === "list"
                ? "bg-muted text-foreground"
                : "text-muted-foreground",
            )}
          >
            <List className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => update({ view: "grid" })}
            aria-pressed={view === "grid"}
            aria-label={t("viewGrid")}
            className={cn(
              "inline-flex size-10 items-center justify-center rounded-full transition-colors",
              view === "grid"
                ? "bg-muted text-foreground"
                : "text-muted-foreground",
            )}
          >
            <LayoutGrid className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

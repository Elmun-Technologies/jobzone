"use client";

import { LayoutGrid, List, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AnimatedSearchInput } from "@/components/ui/animated-search-input";
import { encodePoint } from "@/lib/commute";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";

import { SaveSearchButton } from "./save-search-button";

/** Search box + sort selector + list/grid view toggle for the jobs page. */
export function JobToolbar() {
  const t = useTranslations("jobs");
  const tc = useTranslations("common");
  const tm = useTranslations("commute");
  const { urlPoint } = useHomePoint();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  function onSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = (
      new FormData(event.currentTarget).get("q")?.toString() ?? ""
    ).trim();
    update({ q });
  }

  const currentQ = params.get("q") ?? "";
  const view = params.get("view") === "grid" ? "grid" : "list";

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <form
        onSubmit={onSearch}
        className="bg-muted focus-within:ring-ring flex flex-1 items-center gap-2 rounded-full p-1.5 focus-within:ring-2"
      >
        <Search className="text-muted-foreground ml-2 size-5 shrink-0" />
        <AnimatedSearchInput
          key={currentQ}
          name="q"
          defaultValue={currentQ}
          examples={tc.raw("searchExamples") as string[]}
          ariaLabel={t("search")}
          className="text-foreground placeholder:text-muted-foreground h-10 w-full bg-transparent px-1 outline-none"
        />
        {currentQ ? (
          <button
            type="button"
            onClick={() => update({ q: "" })}
            aria-label={t("clear")}
            className="text-muted-foreground hover:text-foreground inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-colors"
          >
            <X className="size-4" />
          </button>
        ) : null}
        <button
          type="submit"
          className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background hover:bg-ink/85 dark:hover:bg-foreground/85 shrink-0 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors"
        >
          {t("search")}
        </button>
      </form>

      <div className="flex items-center gap-2">
        <SaveSearchButton />
        <select
          value={params.get("sort") ?? ""}
          onChange={(e) => {
            const sort = e.target.value;
            // "Nearest" carries the coarse home point in the URL (the
            // server ranks by it); other sorts leave a radius's point alone.
            if (sort === "nearest" && urlPoint)
              update({ sort, near: encodePoint(urlPoint) });
            else update({ sort });
          }}
          aria-label={t("sort")}
          className="border-border bg-card text-foreground focus-visible:ring-ring h-11 rounded-full border px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
        >
          <option value="">{t("sortNewest")}</option>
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

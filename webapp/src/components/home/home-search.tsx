"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useRef } from "react";

import { useLocalArea } from "@/lib/use-local-area";
import { useDiscoveryTitles } from "@/components/home/discovery";
import { RegionPicker } from "@/components/home/region-picker";
import {
  AnimatedSearchInput,
  useSearchHistoryOwner,
} from "@/components/ui/animated-search-input";
import { buttonVariants } from "@/components/ui/button";
import type { CategoryWithCount } from "@/lib/data/categories";
import { jobsHref, rememberKeyword } from "@/lib/job-search";
import { placeLabel } from "@/lib/place-label";
import { cn } from "@/lib/utils";
import { UZ_REGIONS } from "@/lib/uz-regions";

export function HomeSearch({
  categories,
  titles,
}: {
  categories: CategoryWithCount[];
  titles: string[];
}) {
  const locale = useLocale();
  const visibleTitles = useDiscoveryTitles(titles);
  const t = useTranslations("home");
  const ta = useTranslations("localArea");
  const { area } = useLocalArea();
  const examples = useTranslations("common").raw("searchExamples") as string[];
  const router = useRouter();
  const owner = useSearchHistoryOwner();
  const form = useRef<HTMLFormElement>(null);
  function search(value: string, category = false) {
    const region = form.current
      ? String(new FormData(form.current).get("region") ?? "")
      : "";
    if (!category) rememberKeyword(value, owner);
    router.push(
      jobsHref(`/${locale}/jobs`, "", {
        [category ? "category" : "q"]: value,
        region,
      }),
    );
  }
  return (
    <form
      ref={form}
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        search(String(new FormData(event.currentTarget).get("q") ?? ""));
      }}
      action={`/${locale}/jobs`}
      className="mt-8 flex flex-col gap-2 rounded-[1.75rem] border border-white/10 bg-black/45 p-2 backdrop-blur-xl focus-within:ring-2 focus-within:ring-white/70 sm:flex-row sm:items-center sm:rounded-full"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 px-3">
        <Search className="text-foreground/60 size-5 shrink-0" />
        <AnimatedSearchInput
          name="q"
          categories={categories}
          titles={visibleTitles}
          onPick={(choice) => search(choice.value, choice.kind === "category")}
          examples={examples}
          ariaLabel={t("searchPlaceholder")}
          className="text-foreground placeholder:text-foreground/50 h-12 w-full bg-transparent text-base outline-none"
        />
      </div>
      {/* Below 400px the region and the button stack: side by side
          the region name was cut to "Barc…". */}
      <div className="flex flex-col gap-2 min-[400px]:flex-row min-[400px]:items-center">
        {/* Keep the same canonical regions and URL values as /jobs. */}
        <RegionPicker
          label={t("regionLabel")}
          options={[
            { value: "", label: area ? ta("sortLocal") : t("allRegions") },
            ...UZ_REGIONS.map((r) => ({
              value: r,
              label: placeLabel(locale, r).name,
            })),
          ]}
          className="min-h-12 min-[400px]:flex-1 sm:w-48 sm:flex-none"
        />
        <button
          type="submit"
          className={cn(
            buttonVariants({ variant: "primary", size: "lg" }),
            "shrink-0 px-7",
          )}
        >
          {t("searchCta")}
        </button>
      </div>
    </form>
  );
}

"use client";

import { BookmarkPlus, Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { toast } from "@/components/ui/toast";
import { savedFilters, hasFacet } from "@/lib/saved-filters";
import { saveSearch } from "@/lib/actions/saved-search";
import { track } from "@/lib/analytics/track";
import { playSuccess, primeFeedback } from "@/lib/sound";

/**
 * "Save this search" affordance on the jobs page. Captures the current URL
 * filters and saves them for the seeker. Keyed on the current filter signature
 * so changing search filters immediately re-arms the button for the new query.
 */
export function SaveSearchButton() {
  const t = useTranslations("savedSearches");
  const tc = useTranslations("common");
  const locale = useLocale();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [savedSignature, setSavedSignature] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const q = (params.get("q") ?? "").trim();
  const city = (params.get("city") ?? "").trim();
  const category = (params.get("category") ?? "").trim();
  const dailyPay = params.get("pay") === "daily";
  const literalCriterion = (q || category).replace(/[%_\\\s]+/g, "");
  // Only worth offering when there's actually a criterion to save.
  const filters = savedFilters(Object.fromEntries(params.entries()));
  if (!literalCriterion && !city && !hasFacet(filters)) return null;

  const signature = JSON.stringify([q, category, city, dailyPay, filters]);
  const saved = savedSignature === signature;

  function onSave() {
    primeFeedback();
    const name = q || category || city || filters.region || t("save");
    start(async () => {
      try {
        const res = await saveSearch({
          locale,
          name,
          keywords: q,
          filters,
          city,
          dailyPay,
        });
        if (res.signedOut) {
          const qs = params.toString();
          const next = qs ? `${pathname}?${qs}` : pathname;
          router.push(`/${locale}/sign-in?next=${encodeURIComponent(next)}`);
        } else if (res.ok && !res.error) {
          setSavedSignature(signature);
          playSuccess("save");
          track("saved_search_created", {
            has_query: Boolean(q),
            has_category: Boolean(category),
            has_city: Boolean(city),
          });
        } else if (res.limit !== undefined) {
          toast({
            title: t("limitTitle", { count: res.limit }),
            description: t("limitBody"),
            href: "/tariflar",
            actionLabel: t("limitCta"),
            duration: 10000,
          });
        } else {
          toast({ title: tc("error"), variant: "error" });
        }
      } catch {
        toast({ title: tc("error"), variant: "error" });
      }
    });
  }

  return (
    <button
      type="button"
      onClick={onSave}
      disabled={pending || saved}
      className="border-border text-foreground hover:border-foreground/25 flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors disabled:opacity-70 motion-safe:active:scale-[0.98]"
    >
      {saved ? (
        <Check className="tap-pop size-4 text-emerald-600" />
      ) : (
        <BookmarkPlus className="size-4" />
      )}
      {saved ? t("saved") : t("save")}
    </button>
  );
}

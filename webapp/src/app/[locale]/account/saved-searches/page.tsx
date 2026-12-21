import { Referral } from "@/components/hiring/referral";
import type { Metadata } from "next";
import { BellRing, Search } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { DeleteSavedSearchButton } from "@/components/account/delete-saved-search-button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { getSavedSearches, type SavedSearch } from "@/lib/data/saved-searches";
import { getCurrentUser } from "@/lib/auth/user";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "savedSearches" });
  return { title: t("title"), robots: { index: false } };
}

// Auth-gated, per-user page. Render per request — getCurrentUser()'s try/catch
// swallows the cookies() dynamic signal, so without this Next.js bakes the
// build-time redirect (no session at prerender) into static HTML and bounces
// even signed-in users to sign-in.
export const dynamic = "force-dynamic";

/** Builds the /jobs URL that re-runs a saved search's criteria. */
function runHref({ keywords, city, dailyPay, filters }: SavedSearch): string {
  const sp = new URLSearchParams(filters);
  if (keywords) sp.set("q", keywords);
  if (city) sp.set("city", city);
  if (dailyPay) sp.set("pay", "daily");
  const qs = sp.toString();
  return qs ? `/jobs?${qs}` : "/jobs";
}

export default async function SavedSearchesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // Proxy gates /account; this is the secure (DAL-style) check.
  const user = await getCurrentUser();
  if (!user)
    redirect(`/${locale}/sign-in?next=/${locale}/account/saved-searches`);

  const t = await getTranslations("savedSearches");
  const map = await getTranslations("explore.map");
  const items = await getSavedSearches();

  return (
    <Container className="max-w-2xl py-10">
      <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("title")}
      </h1>
      <p className="text-muted-foreground mt-1 mb-6 text-sm">{t("subtitle")}</p>

      <Referral />
      {items.length === 0 ? (
        <EmptyState
          icon={<BellRing />}
          title={t("emptyTitle")}
          description={t("emptyBody")}
        />
      ) : (
        <ul className="border-border divide-border bg-card divide-y rounded-2xl border">
          {items.map((s) => {
            const href = runHref(s);
            const summary = [
              s.dailyPay && map("daily"),
              s.keywords,
              s.city,
              s.filters?.region,
              s.filters?.category,
              s.filters?.salaryMin &&
                [s.filters.salaryMin, s.filters.currency ?? "UZS"].join(" "),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={s.id} className="flex items-center gap-3 p-4">
                <span className="bg-muted text-primary-ink flex size-9 shrink-0 items-center justify-center rounded-full">
                  <Search className="size-4" />
                </span>
                <Link href={href} className="min-w-0 flex-1">
                  <span className="text-foreground block truncate font-medium">
                    {s.name}
                  </span>
                  {summary ? (
                    <span className="text-muted-foreground block truncate text-sm">
                      {summary}
                    </span>
                  ) : null}
                </Link>
                <Link
                  href={href}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "shrink-0",
                  )}
                >
                  {t("run")}
                </Link>
                <DeleteSavedSearchButton id={s.id} />
              </li>
            );
          })}
        </ul>
      )}
    </Container>
  );
}

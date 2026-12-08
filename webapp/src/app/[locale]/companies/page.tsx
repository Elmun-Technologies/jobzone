import { Building2, Search } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { CompanyCard } from "@/components/companies/company-card";
import { JsonLd } from "@/components/seo/json-ld";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/states";
import { Link } from "@/i18n/navigation";
import { getCompanies } from "@/lib/data/companies";
import {
  breadcrumbJsonLd,
  companiesItemListJsonLd,
  localeAlternates,
  siteUrl,
  socialMetadata,
} from "@/lib/seo";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "company" });
  const tm = await getTranslations({ locale, namespace: "meta" });
  const title = t("directoryTitle");
  const description = `${title} — ${tm("description")}`;
  return {
    title,
    description,
    alternates: localeAlternates(locale, "companies"),
    ...socialMetadata(locale, "companies", title, description),
  };
}

export default async function CompaniesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations("company");
  const tj = await getTranslations("jobs");
  const q = Array.isArray(sp.q) ? sp.q[0] : sp.q;

  const companies = await getCompanies({ q });
  // The directory itself, not a search within it, is what gets described.
  const listLd = q
    ? null
    : companiesItemListJsonLd(companies, locale, t("directoryTitle"));
  const tb = await getTranslations("landingPage");

  return (
    <Container className="py-8">
      {listLd ? <JsonLd data={listLd} /> : null}
      {q ? null : (
        <JsonLd
          data={breadcrumbJsonLd([
            { name: tb("breadcrumbHome"), url: `${siteUrl()}/${locale}` },
            {
              name: t("directoryTitle"),
              url: `${siteUrl()}/${locale}/companies`,
            },
          ])}
        />
      )}
      <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {t("directoryTitle")}
      </h1>

      <form
        action={`/${locale}/companies`}
        className="border-border bg-card mt-4 flex max-w-xl items-center gap-2 rounded-full border p-1.5"
      >
        <Search className="text-muted-foreground ml-2 size-5 shrink-0" />
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          className="text-foreground placeholder:text-muted-foreground h-9 w-full flex-1 bg-transparent px-1 outline-none"
        />
        <button
          type="submit"
          aria-label={tj("search")}
          className={cn(buttonVariants({ variant: "ink", size: "sm" }))}
        >
          <Search aria-hidden className="size-4 sm:hidden" />
          <span className="hidden sm:inline">{tj("search")}</span>
        </button>
      </form>

      <div className="mt-6">
        {companies.length === 0 ? (
          q ? (
            <EmptyState icon={<Building2 />} title={t("none")} />
          ) : (
            // An empty directory at launch: companies appear here with their
            // first vacancy, so the one useful step is to post it.
            <EmptyState
              icon={<Building2 />}
              title={t("emptyTitle")}
              description={t("emptyBody")}
              action={
                <Link
                  href="/employer/jobs/new"
                  className={cn(buttonVariants({ variant: "primary" }))}
                >
                  {t("emptyCta")}
                </Link>
              }
            />
          )
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {companies.map((c) => (
              <li key={c.id}>
                <CompanyCard company={c} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Container>
  );
}

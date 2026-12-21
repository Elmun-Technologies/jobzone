import type { Metadata } from "next";

import { CompanyClaimReview } from "@/components/admin/company-claim-review";
import { Pagination } from "@/components/admin/pagination";
import { StatusBadge } from "@/components/admin/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import {
  CLAIM_PAGE_SIZE,
  claimStatuses,
  getCompanyClaims,
  type ClaimStatus,
} from "@/lib/admin/data/company-claims";
import { pickParam } from "@/lib/admin/search-params";
import { adminStrings } from "@/lib/admin/strings";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate, tashkentClock } from "@/lib/format";

export const metadata: Metadata = { title: adminStrings.nav.companyClaims };
export const dynamic = "force-dynamic";

const route = "/admin/company-claims";

export default async function CompanyClaimsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const { userId } = await requireAdmin(locale);
  const filters = await searchParams;
  const requested = pickParam(filters.status);
  const status =
    requested && Object.hasOwn(claimStatuses, requested)
      ? (requested as ClaimStatus)
      : "pending";
  const n = Number(pickParam(filters.page));
  const page =
    Number.isInteger(n) && n > 0 && (n - 1) * CLAIM_PAGE_SIZE <= 2147483647
      ? n
      : 1;
  const rows = await getCompanyClaims(status, page);

  return (
    <div className="space-y-5">
      <h1 className="text-foreground text-[clamp(1.75rem,3.4vw,2.5rem)] leading-[1.06] font-light tracking-[-0.045em]">
        {adminStrings.nav.companyClaims}
      </h1>
      <nav aria-label="Ariza holati" className="flex flex-wrap gap-2">
        {Object.entries(claimStatuses).map(([key, label]) => (
          <Link
            key={key}
            href={`${route}?status=${key}`}
            prefetch={false}
            aria-current={status === key ? "page" : undefined}
            className={buttonVariants({
              variant: status === key ? "ink" : "outline",
              size: "sm",
            })}
          >
            {label}
          </Link>
        ))}
      </nav>
      {status === "pending" && (
        <section className="bg-muted rounded-xl p-4 text-sm">
          <h2 className="font-semibold">Egalikni oʻtkazishdan oldin</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              Kompaniya sahifasi va vakansiyalar aynan shu tashkilotga tegishli
              ekanini tekshiring.
            </li>
            <li>
              Rasmiy sayt yoki ochiq reyestrdan aloqa maʼlumotini mustaqil
              toping. Arizachi bergan raqamning oʻzi yetarli emas.
            </li>
            <li>
              Rasmiy kanal orqali arizachining shaxsi, lavozimi va kompaniyani
              boshqarish vakolatini tasdiqlang. Parol, SMS kodi yoki pasport
              nusxasini soʻramang.
            </li>
          </ol>
        </section>
      )}
      {rows.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          Bu sahifada arizalar yoʻq.
        </p>
      ) : (
        <div
          className="ph-no-capture ph-no-record ym-hide-content space-y-3"
          data-clarity-mask="true"
        >
          {rows.map((row) => (
            <details
              key={row.id}
              className="border-border bg-card rounded-xl border text-sm [overflow-wrap:anywhere]"
            >
              <summary className="cursor-pointer p-4">
                <span className="text-foreground font-semibold">
                  <bdi>{row.company_name}</bdi>
                </span>
                <span className="text-muted-foreground mx-2">
                  <bdi>{row.applicant_name || row.applicant_id}</bdi> ·{" "}
                  <bdi>{row.position_title}</bdi>
                </span>
                <time
                  className="text-muted-foreground whitespace-nowrap"
                  dateTime={row.created_at}
                >
                  {formatDate(row.created_at)} · {tashkentClock(row.created_at)}
                </time>
              </summary>
              <div className="border-border space-y-4 border-t p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <StatusBadge tone="muted">
                    {claimStatuses[row.status]}
                  </StatusBadge>
                  <Link
                    href={`/companies/${row.company_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium underline"
                  >
                    Kompaniya va vakansiyalar
                  </Link>
                  <Link
                    href={`/admin/companies?q=${encodeURIComponent(row.company_name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium underline"
                  >
                    Moderatsiyada tekshirish
                  </Link>
                </div>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Kompaniya</dt>
                    <dd>
                      <bdi>{row.company_name}</bdi>{" "}
                      {row.company_slug && <bdi>({row.company_slug})</bdi>}
                    </dd>
                    <dd className="font-mono text-xs">{row.company_id}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Arizachi</dt>
                    <dd>
                      <bdi>{row.applicant_name || "—"}</bdi> ·{" "}
                      <bdi>{row.position_title}</bdi>
                    </dd>
                    <dd className="font-mono text-xs">{row.applicant_id}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Arizachi bergan xizmat aloqasi
                    </dt>
                    <dd className="whitespace-pre-wrap">
                      <bdi>{row.contact}</bdi>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Arizachining dalillari
                    </dt>
                    <dd className="whitespace-pre-wrap">
                      <bdi>{row.evidence}</bdi>
                    </dd>
                  </div>
                </dl>
                {row.status === "pending" ? (
                  userId === row.applicant_id ? (
                    <p>
                      Oʻz arizangizni boshqa administrator koʻrib chiqishi
                      kerak.
                    </p>
                  ) : (
                    <CompanyClaimReview claimId={row.id} />
                  )
                ) : (
                  <div className="space-y-1">
                    {row.reviewed_at && (
                      <p>
                        Yopilgan vaqt · {formatDate(row.reviewed_at)} ·{" "}
                        {tashkentClock(row.reviewed_at)}
                      </p>
                    )}
                    {row.reviewed_by && (
                      <p>
                        Administrator ·{" "}
                        <span className="font-mono text-xs">
                          {row.reviewed_by}
                        </span>
                      </p>
                    )}
                    {row.review_note && (
                      <p className="whitespace-pre-wrap">
                        <strong>
                          {row.status === "approved"
                            ? "Tekshiruv asosi"
                            : "Izoh"}
                        </strong>{" "}
                        · <bdi>{row.review_note}</bdi>
                      </p>
                    )}
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
      <Pagination
        pathname={route}
        page={page}
        hasNext={rows.length === CLAIM_PAGE_SIZE}
        query={{ status }}
      />
    </div>
  );
}

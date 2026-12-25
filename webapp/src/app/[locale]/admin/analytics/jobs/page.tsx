import type { Metadata } from "next";

import { DataTable, type Column } from "@/components/admin/data-table";
import {
  InsightsError,
  InsightsHeader,
  num,
  Panel,
} from "@/components/admin/insights";
import { Pagination } from "@/components/admin/pagination";
import { buttonVariants } from "@/components/ui/button";
import { StatCard } from "@/components/ui/stat-card";
import { Link } from "@/i18n/navigation";
import { getJobInterest, INSIGHT_PAGE } from "@/lib/admin/data/insights";
import {
  JOB_SORTS,
  periodOf,
  share,
  type JobInterestGroup,
  type JobInterestRow,
  type JobSort,
} from "@/lib/admin/insights";
import { pickParam } from "@/lib/admin/search-params";
import { requireAdmin } from "@/lib/auth/require-admin";
import { categoryLabel } from "@/lib/category-label";
import { formatDate, groupNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ishlar statistikasi" };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics/jobs";
const SORT_LABEL: Record<JobSort, string> = {
  views: "Eng koʻp koʻrilgan",
  contacts: "Eng koʻp aloqa bosilgan",
  applications: "Eng koʻp ariza kelgan",
  lost: "Koʻrishadi, lekin murojaat yoʻq",
  unseen: "Eʼtibordan chetda",
};
const SORT_HINT: Record<JobSort, string> = {
  views: "Shu davrda eng koʻp ochilgan ochiq vakansiyalar.",
  contacts: "Saytda telefon yoki Telegram tugmasi bosilgan vakansiyalar.",
  applications: "Shu davrda ariza tushgan vakansiyalar.",
  lost: "10 va undan koʻp ochilgan, lekin birorta ham ariza yoki aloqa bosilmagan. Odatda maosh, tavsif yoki aloqa maʼlumotida muammo bor.",
  unseen:
    "Eʼlon qilinganiga 3 kundan oshgan va hali bir marta ham ochilmagan. Eng eskilari birinchi.",
};

export default async function AdminJobInterestPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;
  const days = periodOf(pickParam(sp.days));
  const sort = JOB_SORTS.find((s) => s === pickParam(sp.sort)) ?? "views";
  const category = pickParam(sp.category) ?? null;
  const page = Math.max(1, Number(pickParam(sp.page)) || 1);

  const data = await getJobInterest(days, sort, category, page);
  if (!data) return <InsightsError />;
  const s = data.summary;
  const keep: Record<string, string> =
    days === 30 ? {} : { days: String(days) };
  const filter: Record<string, string> = category ? { category } : {};
  const trade = data.categories.find((c) => c.id === category);
  const tradeName = (c: JobInterestGroup) =>
    c.name ? categoryLabel("uz", { name: c.name }) : "Kategoriyasiz";

  const groupColumns = (
    first: Column<JobInterestGroup>,
  ): Column<JobInterestGroup>[] => [
    first,
    { key: "open", header: "Ochiq", render: (c) => num(c.open) },
    { key: "views", header: "Koʻrish", render: (c) => num(c.views) },
    {
      key: "per",
      header: "Bitta eʼlonga",
      render: (c) => (
        <span className="font-mono text-xs tabular-nums">{c.per_job}</span>
      ),
    },
    {
      key: "unseen",
      header: "Ochilmagan",
      render: (c) => (
        <span className="font-mono text-xs whitespace-nowrap tabular-nums">
          {groupNumber(c.unseen)} · {share(c.unseen, c.open)}
        </span>
      ),
    },
  ];

  const columns: Column<JobInterestRow>[] = [
    {
      key: "job",
      header: "Vakansiya",
      className: "min-w-56",
      render: (j) => (
        <div>
          <Link
            href={{ pathname: `${PATH}/${j.id}`, query: keep }}
            className="text-foreground font-medium underline decoration-[var(--border)] underline-offset-4 hover:decoration-current"
          >
            {j.title}
          </Link>
          <p className="text-muted-foreground text-xs">
            {[j.company, j.city, j.imported ? "import" : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      ),
    },
    {
      key: "views",
      header: "Koʻrish",
      render: (j) => (
        <>
          {num(j.views)}
          {j.total_views !== j.views ? (
            <p className="text-muted-foreground text-xs whitespace-nowrap">
              jami {groupNumber(j.total_views)}
            </p>
          ) : null}
        </>
      ),
    },
    { key: "contacts", header: "Aloqa", render: (j) => num(j.contacts) },
    { key: "apps", header: "Ariza", render: (j) => num(j.applications) },
    { key: "saved", header: "Saqlangan", render: (j) => num(j.bookmarks) },
    {
      key: "posted",
      header: "Joylangan",
      className: "whitespace-nowrap",
      render: (j) => formatDate(j.posted_at),
    },
  ];

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="jobs"
        title="Qaysi ishlar qiziqtiradi, qaysilari chetda"
        hint="Koʻrishlar sayt va ilovadan birga sanaladi, aloqa bosishlar faqat saytdan."
        days={days}
        pathname={PATH}
        query={{ ...filter, ...(sort === "views" ? {} : { sort }) }}
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <StatCard label="Ochiq vakansiyalar" value={s.open} />
        <StatCard
          label="Kamida bir marta ochilgan"
          value={s.viewed}
          hint={share(s.viewed, s.open)}
        />
        <StatCard
          label="Eʼtibordan chetda"
          value={s.unseen}
          hint={`${share(s.unseen, s.open)} · 3+ kun, 0 koʻrish`}
        />
        <StatCard label="Koʻrishlar" value={s.views} />
        <StatCard
          label="Aloqa bosishlar"
          value={s.contacts}
          hint={share(s.contacts, s.views)}
        />
        <StatCard
          label="Arizalar"
          value={s.applications}
          hint={share(s.applications, s.views)}
        />
      </div>

      <Panel title={SORT_LABEL[sort]} hint={SORT_HINT[sort]}>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {JOB_SORTS.map((k) => (
            <Link
              key={k}
              href={{
                pathname: PATH,
                query: {
                  ...keep,
                  ...filter,
                  ...(k === "views" ? {} : { sort: k }),
                },
              }}
              aria-current={k === sort ? "true" : undefined}
              className={cn(
                buttonVariants({
                  variant: k === sort ? "primary" : "outline",
                  size: "sm",
                }),
              )}
            >
              {SORT_LABEL[k]}
            </Link>
          ))}
        </div>
        {trade ? (
          <p className="mb-3 text-sm">
            Kategoriya: <b>{tradeName(trade)}</b>{" "}
            <Link
              href={{ pathname: PATH, query: { ...keep, sort } }}
              className="text-muted-foreground ml-2 underline underline-offset-4"
            >
              hammasi
            </Link>
          </p>
        ) : null}
        <p className="text-muted-foreground mb-3 text-xs">
          Jami: {groupNumber(data.total)}
        </p>
        <DataTable
          columns={columns}
          rows={data.rows}
          rowKey={(j) => j.id}
          emptyTitle="Bunday vakansiya yoʻq"
        />
        <Pagination
          pathname={PATH}
          page={page}
          hasNext={page * INSIGHT_PAGE < data.total}
          query={{ ...keep, ...filter, ...(sort === "views" ? {} : { sort }) }}
        />
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title="Kategoriyalar"
          hint="Qaysi kasblarga talab bor: bitta eʼlonga toʻgʻri keladigan koʻrishga qarang."
        >
          <DataTable
            columns={groupColumns({
              key: "name",
              header: "Kategoriya",
              render: (c) =>
                c.id ? (
                  <Link
                    href={{
                      pathname: PATH,
                      query: { ...keep, sort, category: c.id },
                    }}
                    className="text-foreground underline decoration-[var(--border)] underline-offset-4 hover:decoration-current"
                  >
                    {tradeName(c)}
                  </Link>
                ) : (
                  tradeName(c)
                ),
            })}
            rows={data.categories}
            rowKey={(c) => c.id ?? "none"}
          />
        </Panel>
        <Panel title="Hududlar">
          <DataTable
            columns={groupColumns({
              key: "name",
              header: "Hudud",
              render: (r) => r.name || "Koʻrsatilmagan",
            })}
            rows={data.regions}
            rowKey={(r) => r.name || "none"}
          />
        </Panel>
      </div>
    </div>
  );
}

import type { Metadata } from "next";

import { DataTable, type Column } from "@/components/admin/data-table";
import {
  Funnel,
  InsightsError,
  InsightsHeader,
  num,
  Panel,
} from "@/components/admin/insights";
import { Pagination } from "@/components/admin/pagination";
import { StatCard } from "@/components/ui/stat-card";
import { Link } from "@/i18n/navigation";
import { getEmployers, INSIGHT_PAGE } from "@/lib/admin/data/insights";
import { share, waitText, type Employers } from "@/lib/admin/insights";
import { periodOf } from "@/lib/admin/period";
import { pickParam } from "@/lib/admin/search-params";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate, groupNumber } from "@/lib/format";

export const metadata: Metadata = { title: "Ish beruvchilar statistikasi" };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics/employers";

export default async function AdminEmployersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const sp = await searchParams;
  const period = periodOf(sp);
  const page = Math.max(1, Number(pickParam(sp.page)) || 1);
  const data = await getEmployers(period, page);
  if (!data) return <InsightsError />;
  const { funnel: f, summary: s } = data;

  const columns: Column<Employers["rows"][number]>[] = [
    {
      key: "company",
      header: "Kompaniya",
      className: "min-w-48",
      render: (c) => (
        <div>
          <Link
            href={`/admin/analytics/people/${c.owner_id}`}
            className="text-foreground font-medium underline decoration-[var(--border)] underline-offset-4 hover:decoration-current"
          >
            {c.name}
          </Link>
          <p className="text-muted-foreground text-xs">
            {[c.city, c.verified ? "tasdiqlangan" : null]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "jobs",
      header: "Eʼlon",
      render: (c) => (
        <>
          {num(c.open)}
          <p className="text-muted-foreground text-xs whitespace-nowrap">
            jami {groupNumber(c.jobs)}
          </p>
        </>
      ),
    },
    { key: "views", header: "Koʻrish", render: (c) => num(c.views) },
    { key: "apps", header: "Ariza", render: (c) => num(c.applications) },
    {
      key: "answered",
      header: "Javob bergan",
      render: (c) => (
        <>
          {num(c.answered)}
          <p className="text-muted-foreground text-xs">
            {share(c.answered, c.applications)}
          </p>
        </>
      ),
    },
    {
      key: "wait",
      header: "Javob vaqti",
      className: "whitespace-nowrap",
      render: (c) => waitText(c.hours),
    },
    { key: "hired", header: "Ishga olgan", render: (c) => num(c.hired) },
    {
      key: "last",
      header: "Oxirgi eʼlon",
      className: "whitespace-nowrap",
      render: (c) => formatDate(c.last_at),
    },
  ];

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="employers"
        title="Ish beruvchilar"
        hint="Oʻzi roʻyxatdan oʻtgan kompaniyalar. Telegramdan olingan eʼlonlar egasiz, ular alohida sanaladi."
        period={period}
        exportAs="employers"
        pathname={PATH}
      />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <StatCard label="Kompaniyalar" value={s.companies} />
        <StatCard
          label="Ochiq eʼloni bor"
          value={s.active}
          hint={share(s.active, s.companies)}
        />
        <StatCard label="Oʻzlari joylagan ochiq eʼlonlar" value={s.own_jobs} />
        <StatCard
          label="Import qilingan ochiq eʼlonlar"
          value={s.imported_jobs}
        />
        <StatCard
          label="Javob berilgan arizalar"
          value={s.answered}
          hint={`${groupNumber(s.applications)} dan · ${share(s.answered, s.applications)}`}
        />
        <StatCard
          label="Birorta arizaga javob bermagan kompaniya"
          value={s.silent}
        />
      </div>
      <Panel
        title="Yangi ish beruvchilar yoʻli"
        hint="Shu davrda kelganlar. Kompaniya ochish roʻyxatdan keyin ham boʻlishi mumkin."
      >
        <Funnel
          steps={[
            { label: "Ish beruvchi sifatida kirgan", value: f.registered },
            { label: "Kompaniya ochgan", value: f.company },
            { label: "Vakansiya joylagan", value: f.posted },
            { label: "Ariza olgan", value: f.applicants },
            { label: "Arizaga javob bergan", value: f.answered },
            { label: "Ishga olgan", value: f.hired },
          ]}
        />
      </Panel>
      <Panel
        title={`Kompaniyalar (${groupNumber(data.total)})`}
        hint="Koʻrish, ariza va javoblar tanlangan davr boʻyicha. Nomni bossangiz, egasining tarixi ochiladi; har bir ochish jurnalga yoziladi."
      >
        <DataTable columns={columns} rows={data.rows} rowKey={(c) => c.id} />
        <Pagination
          pathname={PATH}
          page={page}
          hasNext={page * INSIGHT_PAGE < data.total}
          query={period.query}
        />
      </Panel>
    </div>
  );
}

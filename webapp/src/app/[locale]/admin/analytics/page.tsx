import type { Metadata } from "next";

import { DataTable, type Column } from "@/components/admin/data-table";
import {
  against,
  InsightsError,
  InsightsHeader,
  num,
  Panel,
  ShareBars,
} from "@/components/admin/insights";
import { getOverview } from "@/lib/admin/data/insights";
import { share, type Growth, type Overview } from "@/lib/admin/insights";
import { periodOf, periodText } from "@/lib/admin/period";
import { adminStrings } from "@/lib/admin/strings";
import { requireAdmin } from "@/lib/auth/require-admin";
import { categoryLabel } from "@/lib/category-label";
import { groupNumber } from "@/lib/format";

export const metadata: Metadata = { title: adminStrings.nav.analytics };
export const dynamic = "force-dynamic";

const PATH = "/admin/analytics";

export default async function AdminOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  await requireAdmin(locale);
  const period = periodOf(await searchParams);
  const o = await getOverview(period);
  if (!o) return <InsightsError />;

  const rows: { key: string; label: string; g: Growth; note: string }[] = [
    {
      key: "jobs",
      label: "Vakansiyalar",
      g: o.jobs,
      note: `ochiq; ish beruvchilarning oʻzi joylagani ${groupNumber(o.jobs_own)}, qolgani import. Shu kungacha jami ${groupNumber(o.jobs_total)}`,
    },
    {
      key: "companies",
      label: "Kompaniyalar",
      g: o.companies,
      note: `egasi roʻyxatdan oʻtgani ${groupNumber(o.companies_owned)}, qolgani eʼlonlardan ochilgan`,
    },
    {
      key: "seekers",
      label: "Ish izlovchilar",
      g: o.seekers,
      note: "roʻyxatdan oʻtgan",
    },
    {
      key: "resumes",
      label: "Rezyumelar",
      g: o.resumes,
      note: `kamida yarmi toʻldirilgan; toʻliq tayyori ${groupNumber(o.resumes_ready)}`,
    },
    {
      key: "employers",
      label: "Ish beruvchilar",
      g: o.employers,
      note: "hisob ochgan",
    },
    {
      key: "applications",
      label: "Arizalar",
      g: o.applications,
      note: `sayt va ilova orqali; tanlangan davrda ishga olingan ${groupNumber(o.hired)}`,
    },
  ];
  const sectorColumns: Column<Overview["sectors"][number]>[] = [
    {
      key: "name",
      header: "Soha",
      render: (s) => categoryLabel("uz", { name: s.name }),
    },
    {
      key: "companies",
      header: "Kompaniya",
      render: (s) => (
        <>
          {num(s.companies)}
          <span className="text-muted-foreground text-xs">
            {" "}
            · {share(s.companies, o.companies[0])}
          </span>
        </>
      ),
    },
    { key: "jobs", header: "Ochiq vakansiya", render: (s) => num(s.jobs) },
  ];

  return (
    <div className="space-y-6">
      <InsightsHeader
        tab="overview"
        title="Yollada nima bor"
        hint={`Katta son bugungi holat, yonidagi oʻsish ${periodText(period)} uchun.`}
        period={period}
        pathname={PATH}
      />
      <Panel title="Hammasi bitta joyda">
        <DataTable
          rows={rows}
          rowKey={(r) => r.key}
          columns={[
            {
              key: "label",
              header: "Nima",
              className: "min-w-32",
              render: (r) => (
                <div>
                  <p className="text-foreground font-medium">{r.label}</p>
                  <p className="text-muted-foreground text-xs">{r.note}</p>
                </div>
              ),
            },
            {
              key: "now",
              header: "Hozir",
              render: (r) => (
                <span className="text-foreground text-xl font-light whitespace-nowrap tabular-nums">
                  {groupNumber(r.g[0])}
                </span>
              ),
            },
            {
              key: "added",
              header: "Davrda qoʻshildi",
              render: (r) => (
                <>
                  <span className="font-mono text-sm tabular-nums">
                    +{groupNumber(r.g[1])}
                  </span>
                  <p className="text-muted-foreground text-xs">
                    {against(r.g[1], r.g[2]) ??
                      `oldingi davrda ${groupNumber(r.g[2])}`}
                  </p>
                </>
              ),
            },
          ]}
        />
      </Panel>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title="Kompaniyalar qaysi sohada"
          hint={`Kompaniya eng koʻp qaysi ishga odam izlasa, shu sohada hisoblanadi. Vakansiyasi yoʻq kompaniyalar: ${groupNumber(o.unsorted)}.`}
        >
          <DataTable
            columns={sectorColumns}
            rows={o.sectors}
            rowKey={(s) => s.name}
          />
        </Panel>
        <Panel
          title="Vakansiyalar qayerdan kelgan"
          hint="Shu davrda qoʻshilganlari; yonida hozir ochiq turgani."
        >
          <ShareBars
            items={o.feeds.map((f) => ({
              label: f.label || "Ish beruvchining oʻzi",
              value: f.n,
              note: `${groupNumber(f.open)} ochiq`,
            }))}
          />
        </Panel>
      </div>
    </div>
  );
}

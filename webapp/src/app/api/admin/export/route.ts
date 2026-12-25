import type { NextRequest } from "next/server";

import {
  getEmployers,
  getJobInterest,
  getMarket,
  getMoney,
  getSeekers,
  getTraffic,
  logExport,
} from "@/lib/admin/data/insights";
import {
  employersSheet,
  EXPORT_REPORTS,
  jobsSheet,
  marketSheet,
  moneySheet,
  seekersSheet,
  toCsv,
  trafficSheet,
} from "@/lib/admin/export";
import { JOB_SORTS } from "@/lib/admin/insights";
import { periodOf } from "@/lib/admin/period";

export const dynamic = "force-dynamic";

const MAX_ROWS = 20_000;

/** Every page of a list, or null when one could not be read. */
async function every<T>(
  size: number,
  read: (page: number) => Promise<{ total: number; rows: T[] } | null>,
): Promise<T[] | null> {
  const rows: T[] = [];
  for (let page = 1; rows.length < MAX_ROWS; page++) {
    const part = await read(page);
    if (!part) return null;
    rows.push(...part.rows);
    if (part.rows.length < size) break;
  }
  return rows;
}

/** A statistics report as a file for Excel. The readers re-check the admin in
 * the database; the export itself goes into the audit log first. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const report = EXPORT_REPORTS.find((r) => r === q.get("report"));
  if (!report) return new Response(null, { status: 404 });
  const p = periodOf(Object.fromEntries(q));
  if (!(await logExport(report, p))) return new Response(null, { status: 403 });

  const sheet = await (async () => {
    switch (report) {
      case "money": {
        const rows = await every(500, (page) => getMoney(p, page, 500));
        return rows && moneySheet(rows);
      }
      case "market": {
        const m = await getMarket(p, q.get("region"), q.get("trade"));
        return m && marketSheet(m);
      }
      case "traffic": {
        const t = await getTraffic(p, null);
        return t && trafficSheet(t.sources);
      }
      case "jobs": {
        const sort = JOB_SORTS.find((s) => s === q.get("sort")) ?? "views";
        const rows = await every(500, (page) =>
          getJobInterest(p, sort, q.get("category"), page, 500),
        );
        return rows && jobsSheet(rows);
      }
      case "seekers": {
        const rows = await every(500, (page) => getSeekers(p, page, 500));
        return rows && seekersSheet(rows);
      }
      case "employers": {
        const rows = await every(500, (page) => getEmployers(p, page, 500));
        return rows && employersSheet(rows);
      }
    }
  })();
  if (!sheet) return new Response(null, { status: 503 });
  return new Response(toCsv(sheet.head, sheet.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="yolla-${report}-${p.from}_${p.to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

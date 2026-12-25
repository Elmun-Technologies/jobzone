import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Panel } from "@/components/admin/insights";
import { StatCard } from "@/components/ui/stat-card";
import { Link } from "@/i18n/navigation";
import { getPerson } from "@/lib/admin/data/insights";
import {
  localeLabel,
  resumeMissingLabel,
  roleLabel,
  signInLabel,
  timelineLabel,
} from "@/lib/admin/insights";
import { requireAdmin } from "@/lib/auth/require-admin";
import { formatDate, tashkentClock } from "@/lib/format";

export const metadata: Metadata = { title: "Foydalanuvchi tarixi" };
export const dynamic = "force-dynamic";

export default async function AdminPersonPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  await requireAdmin(locale);
  const p = await getPerson(id);
  if (!p) notFound();
  const employer = p.role === "employer";

  return (
    <div className="space-y-6">
      <header>
        <Link
          href={
            employer ? "/admin/analytics/employers" : "/admin/analytics/seekers"
          }
          className="text-muted-foreground text-sm underline underline-offset-4"
        >
          {employer ? "Ish beruvchilar" : "Ish izlovchilar"}
        </Link>
        <h1 className="text-foreground mt-2 text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.1] font-light tracking-[-0.04em]">
          {p.name || "Ismsiz"}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {[
            p.role ? roleLabel(p.role) : "Rol tanlanmagan",
            p.position,
            p.city,
            p.suspended ? "bloklangan" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </header>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        {employer ? (
          <StatCard label="Vakansiyalar" value={p.counts.jobs} />
        ) : (
          <>
            <StatCard label="Arizalar" value={p.counts.applications} />
            <StatCard label="Saqlangan ishlar" value={p.counts.bookmarks} />
            <StatCard label="Saqlangan qidiruvlar" value={p.counts.searches} />
            <StatCard
              label="Rezyumesi koʻrilgan"
              value={p.counts.resume_views}
            />
            <StatCard label="Rezyume bali" value={p.points} hint="6 dan" />
          </>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Panel title="Qadamlar" hint="Oxirgi 100 ta, Toshkent vaqti">
          <ol className="space-y-3">
            {p.timeline.map((e, i) => (
              <li
                key={`${e.at}-${i}`}
                className="border-border flex flex-wrap gap-x-4 gap-y-1 border-b pb-3 text-sm last:border-b-0 last:pb-0"
              >
                <time
                  dateTime={e.at}
                  className="text-muted-foreground w-32 shrink-0 font-mono text-xs leading-5 tabular-nums"
                >
                  {formatDate(e.at)} {tashkentClock(e.at)}
                </time>
                <span className="text-foreground min-w-0 flex-1 basis-48">
                  {timelineLabel(e.kind)}
                  {e.label ? (
                    <>
                      {" — "}
                      {e.job_id ? (
                        <Link
                          href={`/admin/analytics/jobs/${e.job_id}`}
                          className="underline underline-offset-4"
                        >
                          {e.label}
                        </Link>
                      ) : (
                        e.label
                      )}
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
        </Panel>
        <div className="space-y-4">
          <Panel title="Hisob">
            <dl className="space-y-2 text-sm">
              {[
                ["Kirish usuli", p.sign_in ? signInLabel(p.sign_in) : "—"],
                ["Telegram ulangan", p.telegram ? "Ha" : "Yoʻq"],
                ["Til", p.locale ? localeLabel(p.locale) : "—"],
                ["Kelgan", formatDate(p.created_at)],
                ["Profil yangilangan", formatDate(p.updated_at)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-foreground text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          {!employer && p.missing.length ? (
            <Panel title="Rezyumeda yetishmaydi">
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {p.missing.map((m) => (
                  <li key={m}>{resumeMissingLabel(m)}</li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}

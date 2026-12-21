import { getNow } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { hasSupabase } from "@/lib/data/supabase-env";
import { hiringCopy } from "./copy";
import { ShiftCard } from "./shifts";
import { Interviews } from "./interviews";
import { Link } from "@/i18n/navigation";
import type { Job } from "@/lib/data/types";

export async function HiringInbox({ employer }: { employer: boolean }) {
  if (!hasSupabase()) return null;
  const db = await createClient();
  const [{ data }, { data: shifts }] = await Promise.all([
    db.rpc("hiring_inbox", { employer }),
    db
      .from("my_shifts")
      .select("*")
      .eq("employer", employer)
      .order("shift_start", { ascending: false }),
  ]);
  const ids = new Set(shifts?.map((s) => s.id));
  const rows = Array.isArray(data)
    ? data.filter((r) => !ids.has(r.application_id))
    : [];
  const now = (await getNow()).getTime();
  return (
    <>
      {!!shifts?.length && (
        <section className="my-4">
          <h2 className="text-lg font-semibold">Yolla Smena</h2>
          {shifts.map((s) => (
            <ShiftCard key={s.id} item={s} now={now} />
          ))}
        </section>
      )}
      {!!rows.length && <Interviews rows={rows} employer={employer} />}
    </>
  );
}
export async function Insights({
  job,
  locale,
  unit,
}: {
  job: Job;
  locale: string;
  unit: string;
}) {
  if (!hasSupabase()) return null;
  const db = await createClient();
  const { data: d } = await db.rpc("job_insights", { p_id: job.id });
  if (!d) return null;
  const t = hiringCopy(locale);
  const amount = (v: number) =>
    new Intl.NumberFormat(locale).format(v) + " " + job.currency + " " + unit;
  const lines = [
    d.fixed != null && [t("fixed"), amount(d.fixed)],
    d.bonus > 0 && [t("bonus"), amount(d.bonus)],
    d.median != null && [
      t("market"),
      amount(d.median) +
        " · " +
        job.region +
        " · " +
        d.sample +
        " " +
        t("sample"),
    ],
    d.reply_hours != null && [
      t("response"),
      d.reply_hours + " " + t("hours") + " · " + d.replies + " " + t("answers"),
    ],
    !!d.matched?.length && [t("matched"), d.matched.join(" · ")],
    !!d.missing?.length && [t("missing"), d.missing.join(" · ")],
  ].filter((v): v is [string, string] => Array.isArray(v));
  if (!lines.length) return null;
  return (
    <aside className="bg-muted mb-6 rounded-2xl p-5 text-sm">
      <dl className="grid gap-4 sm:grid-cols-2">
        {lines.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="mt-1 font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {!!d.missing?.length && (
        <Link
          href="/account/learning"
          className="mt-4 inline-block font-semibold underline"
        >
          {t("learn")} →
        </Link>
      )}
    </aside>
  );
}

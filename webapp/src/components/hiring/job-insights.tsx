"use client";
import { useEffect, useState } from "react";
import { useSession } from "@/components/auth/session-provider";
import { hasSupabase } from "@/lib/data/supabase-env";
import { hiringCopy, localTime } from "./copy";
import { Link } from "@/i18n/navigation";
import { salaryText } from "@/lib/format";
import type { Shift } from "./shifts";

interface Stats {
  quality: number;
  prompt_rate: number | null;
  paid_rate: number | null;
  fixed: number | null;
  bonus: number | null;
  median: number | null;
  sample: number | null;
  reply_hours: number | null;
  replies: number | null;
  matched: string[] | null;
  missing: string[] | null;
}
interface Props {
  id: string;
  currency: string;
  region?: string | null;
  locale: string;
  unit: string;
  daily: boolean;
}
// Never read authentication cookies while statically rendering public vacancies.
export function Insights({ id, currency, region, locale, unit, daily }: Props) {
  const { userId, signedIn } = useSession();
  const [result, setResult] = useState<{
    id: string;
    viewer: string | null;
    stats: Stats;
    shift: Shift | null;
  }>();
  useEffect(() => {
    if (!hasSupabase() || signedIn === null) return;
    let active = true;
    void import("@/lib/supabase/client")
      .then(async ({ createClient }) => {
        const db = createClient();
        const [{ data }, shift] = await Promise.all([
          db.rpc("job_insights", { p_id: id }),
          daily
            ? db.from("shift_board").select("*").eq("id", id).maybeSingle()
            : null,
        ]);
        if (active && data)
          setResult({
            id,
            viewer: userId,
            stats: data,
            shift: shift?.data ?? null,
          });
      })
      .catch(() => {
        /* The standard vacancy and application remain available. */
      });
    return () => {
      active = false;
    };
  }, [id, userId, signedIn, daily]);
  if (!result || result.id !== id || result.viewer !== userId) return null;
  const { stats: d, shift } = result;
  const t = hiringCopy(locale);
  const amount = (v: number) =>
    salaryText(
      {
        salaryMin: v,
        salaryMax: v,
        currency,
        salaryPeriod: daily ? "day" : "month",
      },
      unit,
      locale,
    );
  const lines = [
    shift && [
      "Yolla Smena",
      localTime(shift.shift_start) +
        " – " +
        localTime(shift.shift_end) +
        " · UTC+5",
    ],
    shift && [t("payment"), localTime(shift.shift_pay_at) + " · UTC+5"],
    shift && [t("places"), String(shift.remaining)],
    d.fixed != null && [t("fixed"), amount(d.fixed)],
    d.bonus != null && d.bonus > 0 && [t("bonus"), amount(d.bonus)],
    d.median != null && [
      t("market"),
      amount(d.median) + " · " + region + " · " + d.sample + " " + t("sample"),
    ],
    d.reply_hours != null && [
      t("response"),
      d.reply_hours + " " + t("hours") + " · " + d.replies + " " + t("answers"),
    ],
    d.prompt_rate != null && [t("promptRate"), d.prompt_rate + "%"],
    d.paid_rate != null && [t("paidRate"), d.paid_rate + "%"],
    d.quality != null && [t("quality"), d.quality + "/100"],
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

import { getNow } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { hasSupabase } from "@/lib/data/supabase-env";
import { ShiftCard } from "@/components/hiring/shifts";
import { hiringCopy } from "@/components/hiring/copy";
import { Link } from "@/i18n/navigation";
export const dynamic = "force-dynamic";
export default async function Shifts({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ day?: string }>;
}) {
  const { locale } = await params;
  const now = (await getNow()).getTime(),
    tomorrow = (await searchParams).day === "tomorrow",
    t = hiringCopy(locale);
  const day = new Date(now + 5 * 3600000 + (tomorrow ? 86400000 : 0))
    .toISOString()
    .slice(0, 10);
  const start = Date.parse(day + "T00:00:00+05:00");
  const query = hasSupabase()
    ? await (
        await createClient()
      )
        .from("shift_board")
        .select("*")
        .gte("shift_start", new Date(start).toISOString())
        .lt("shift_start", new Date(start + 86400000).toISOString())
        .order("shift_start")
    : null;
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/jobs?pay=daily">← {t("daily")}</Link>
      <h1 className="my-4 text-3xl font-semibold">Yolla Smena</h1>
      <nav className="mb-6 flex gap-2">
        {(["today", "tomorrow"] as const).map((k) => {
          const active = tomorrow === (k === "tomorrow");
          return (
            <Link
              aria-current={active ? "page" : undefined}
              key={k}
              href={`/jobs/shifts?day=${k}`}
              className={`rounded-full px-5 py-3 font-semibold ${active ? "bg-primary text-black" : "bg-muted"}`}
            >
              {t(k)}
            </Link>
          );
        })}
      </nav>
      {query?.error ? (
        <p role="alert">{t("retry")}</p>
      ) : query?.data?.length ? (
        query.data.map((s) => <ShiftCard key={s.id} item={s} now={now} />)
      ) : (
        <p>{t("empty")}</p>
      )}
    </div>
  );
}

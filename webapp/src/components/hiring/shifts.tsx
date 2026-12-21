"use client";
import { salaryText } from "@/lib/format";
import { useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { changeShift } from "@/lib/actions/interviews";
import { hiringCopy, localTime } from "./copy";
import { Link } from "@/i18n/navigation";
export type Shift = {
  id: string;
  title: string;
  shift_start: string;
  shift_end: string;
  shift_pay_at: string;
  address_text: string;
  fixed_pay: number;
  currency: string;
  remaining?: number;
  participant?: string;
  state?: "reserved" | "finished" | "paid" | "disputed" | "cancelled" | null;
  employer?: boolean;
};
export function ShiftCard({ item: s, now }: { item: Shift; now: number }) {
  const locale = useLocale(),
    t = hiringCopy(locale);
  const [busy, start] = useTransition(),
    [error, fail] = useState(false);
  const upcoming = Date.parse(s.shift_start) > now,
    over = Date.parse(s.shift_end) <= now,
    due = Date.parse(s.shift_pay_at) <= now;
  function action(key: "reserve" | "finish" | "paid" | "cancel" | "dispute") {
    return (
      <button
        disabled={busy}
        className="bg-foreground text-background rounded-xl px-4 py-3 font-semibold disabled:opacity-50"
        onClick={() => {
          if (!window.confirm(t(key) + " · " + s.title + "?")) return;
          start(async () => {
            try {
              fail(!(await changeShift(s.id, key)));
            } catch {
              fail(true);
            }
          });
        }}
      >
        {t(key)}
      </button>
    );
  }
  return (
    <article className="border-border bg-card my-3 rounded-3xl border p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{s.title}</h3>
        <strong>
          {salaryText(
            {
              salaryMin: s.fixed_pay,
              salaryMax: s.fixed_pay,
              currency: s.currency,
              salaryPeriod: "day",
            },
            null,
            locale,
          )}
        </strong>
      </div>
      <p className="text-muted-foreground">
        {s.participant && s.participant + " · "}
        {s.address_text}
      </p>
      <p className="mt-3 font-medium">
        {localTime(s.shift_start)} – {localTime(s.shift_end)} · UTC+5
      </p>
      <p>
        {t("payment")} · {localTime(s.shift_pay_at)}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {s.remaining != null ? (
          <>
            <span>
              {t("places")} · {s.remaining}
            </span>
            <Link
              className="bg-primary rounded-full px-5 py-2 font-semibold text-black"
              href={`/jobs/${s.id}?pay=daily`}
            >
              {t("details")} →
            </Link>
          </>
        ) : (
          <>
            <strong>{s.state ? t(s.state) : t("waiting")}</strong>
            {s.employer && !s.state && upcoming && action("reserve")}
            {s.state === "reserved" && upcoming && action("cancel")}
            {s.state === "reserved" && s.employer && over && action("finish")}
            {!s.employer &&
              over &&
              s.state &&
              ["reserved", "finished", "disputed"].includes(s.state) &&
              action("paid")}
            {!s.employer &&
              due &&
              (s.state === "reserved" || s.state === "finished") &&
              action("dispute")}
          </>
        )}
      </div>
      {error && <p role="alert">{t("error")}</p>}
    </article>
  );
}

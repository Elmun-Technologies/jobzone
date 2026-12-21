"use client";
import { useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { interviewReply } from "@/lib/actions/interviews";
import { hiringCopy } from "./copy";
export interface Interview {
  application_id: string;
  job_id: string;
  participant: string | null;
  title: string;
  applied_at: string;
  overdue: boolean;
  slots: string[] | null;
  chosen: string | null;
  revision: string | null;
  state: "cancelled" | "offered" | "declined" | "accepted" | null;
}
const button =
  "rounded-full border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50";
function InterviewRow({
  row: r,
  employer,
}: {
  row: Interview;
  employer: boolean;
}) {
  const locale = useLocale(),
    t = hiringCopy(locale);
  const [busy, start] = useTransition();
  const [error, setError] = useState(false);
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: "Asia/Tashkent",
      dateStyle: "medium",
      timeStyle: "short",
      hour12: false,
    }).format(new Date(iso));
  function send(action: string, times: string[] = []) {
    setError(false);
    start(async () => {
      try {
        setError(
          !(await interviewReply(r.application_id, action, r.revision, times)),
        );
      } catch {
        setError(true);
      }
    });
  }
  return (
    <li className="border-border space-y-2 border-t py-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>
          {r.participant} · {r.title}
        </strong>
        <span
          className={
            r.overdue
              ? "font-semibold text-orange-600 dark:text-orange-300"
              : "text-muted-foreground"
          }
        >
          {r.overdue ? t("late") : r.state ? t(r.state) : t("waiting")}
        </span>
      </div>
      <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
        {fmt(r.applied_at)}
        {employer && (
          <Link
            className="underline"
            href={`/employer/jobs/${r.job_id}/applicants`}
          >
            {t("profile")}
          </Link>
        )}
      </div>
      {r.chosen && <p className="font-semibold">{fmt(r.chosen)} · UTC+5</p>}
      {r.state === "offered" && (
        <div className="flex flex-wrap items-center gap-2">
          {r.slots?.map((time) =>
            employer ? (
              <span key={time}>{fmt(time)} UTC+5</span>
            ) : (
              <button
                key={time}
                className={button}
                disabled={busy}
                onClick={() => send("accept", [time])}
              >
                {t("accept")} · {fmt(time)} UTC+5
              </button>
            ),
          )}
          {!employer && (
            <button
              className={button}
              disabled={busy}
              onClick={() => send("decline")}
            >
              {t("decline")}
            </button>
          )}
        </div>
      )}
      {employer && r.state !== "accepted" && (
        <details>
          <summary className="cursor-pointer font-semibold">
            {t("offer")}
          </summary>
          <p className="my-2 text-xs">{t("clock")}</p>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              send(
                "offer",
                fd
                  .getAll("time")
                  .filter(Boolean)
                  .map((v) => String(v) + ":00+05:00"),
              );
            }}
          >
            {[1, 2].map((n) => (
              <input
                key={n}
                type="datetime-local"
                aria-label={t("offer") + " " + n}
                name="time"
                required={n === 1}
                className="min-w-0 rounded-xl border p-2"
              />
            ))}
            <button
              disabled={busy}
              className="bg-primary rounded-full px-4 py-2 font-semibold text-black"
            >
              {t("offer")}
            </button>
          </form>
        </details>
      )}
      {(r.state === "accepted" || (employer && r.state === "offered")) && (
        <button
          className={button}
          disabled={busy}
          onClick={() => send("cancel")}
        >
          {t("cancel")}
        </button>
      )}
      {error && <p role="alert">{t("error")}</p>}
    </li>
  );
}
export function Interviews({
  rows,
  employer,
}: {
  rows: Interview[];
  employer: boolean;
}) {
  const t = hiringCopy(useLocale());
  const [limit, show] = useState(4);
  const late = rows.filter((r) => r.overdue).length;
  return (
    <section className="bg-card my-4 rounded-3xl px-5 pt-5 pb-2">
      <h2 className="mb-4 text-lg font-bold">
        {employer ? t("queue") : t("interviews")}{" "}
        {employer && late > 0 && (
          <span className="bg-primary rounded-full px-2 py-1 text-sm text-black">
            {late} · 48h+
          </span>
        )}
      </h2>
      <ul>
        {rows.slice(0, limit).map((row) => (
          <InterviewRow
            key={row.application_id + (row.revision ?? "")}
            row={row}
            employer={employer}
          />
        ))}
      </ul>
      {rows.length > limit && (
        <button className={button} onClick={() => show(limit + 10)}>
          {t("more")}
        </button>
      )}
    </section>
  );
}

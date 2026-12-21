"use client";

import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DEFAULT_INVITE_PERIOD,
  encodeJobInvite,
  INVITE_PARAM,
  INVITE_PERIODS,
  INVITE_SCHEDULES,
  missingInviteFields,
  normalizeMoney,
  parseInviteRows,
  type InvitePeriod,
  type JobInvite,
} from "@/lib/job-invite";
import { adminStrings } from "@/lib/admin/strings";

const s = adminStrings.invite;

const inputClass =
  "border-border bg-background text-foreground placeholder:text-muted-foreground h-9 w-full rounded-lg border px-2.5 text-sm focus-visible:outline-none";

type Lang = "uz" | "ru";

function inviteLink(origin: string, lang: Lang, invite: JobInvite): string {
  return `${origin}/${lang}/employer/jobs/new?${INVITE_PARAM}=${encodeJobInvite(invite)}`;
}

function message(lang: Lang, title: string, link: string): string {
  return lang === "ru"
    ? `Здравствуйте! Мы подготовили вашу вакансию «${title}» на Yolla. Проверьте и опубликуйте её одним нажатием — это бесплатно: ${link}`
    : `Assalomu alaykum! «${title}» vakansiyangizni Yollaʼda tayyorlab qoʻydik. Tekshirib, bir tugma bilan eʼlon qiling — bu bepul: ${link}`;
}

function PeriodSelect({
  value,
  onChange,
  row,
}: {
  value: InvitePeriod;
  onChange: (period: InvitePeriod) => void;
  row?: number;
}) {
  const t = useTranslations("employer.post");
  return (
    <select
      className={inputClass}
      aria-label={row ? `${t("salaryPeriod")} #${row}` : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value as InvitePeriod)}
    >
      {INVITE_PERIODS.map((period) => (
        <option key={period} value={period}>
          {t(`period.${period}`)}
        </option>
      ))}
    </select>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          setDone(false);
        }
      }}
      className="border-border text-foreground hover:bg-muted inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {done ? s.copied : label}
    </button>
  );
}

const FIELD_LABEL: Record<
  ReturnType<typeof missingInviteFields>[number],
  string
> = {
  title: s.title,
  categoryId: s.category,
  city: s.city,
  salaryMin: s.salaryFrom,
};

/**
 * Admin → "Vakansiya havolasi": fill in a vacancy for an employer you talked
 * to (or paste many rows from a spreadsheet) and get links that open the
 * post form pre-filled. The employer signs in and publishes it themselves.
 */
export function VacancyInviteTool({
  origin,
  categories,
}: {
  origin: string;
  categories: Array<{ id: string; name: string }>;
}) {
  const t = useTranslations("employer.post");
  const [lang, setLang] = useState<Lang>("uz");
  const [form, setForm] = useState({
    title: "",
    categoryId: "",
    city: "",
    salaryMin: "",
    salaryMax: "",
    salaryPeriod: DEFAULT_INVITE_PERIOD,
    schedulePattern: "",
    nightShift: false,
    contactPhone: "",
    description: "",
  });
  const [made, setMade] = useState<{ title: string; link: string } | null>(
    null,
  );
  const [rowsText, setRowsText] = useState("");
  const [bulkPeriod, setBulkPeriod] = useState<InvitePeriod>(
    DEFAULT_INVITE_PERIOD,
  );
  const [rowPeriods, setRowPeriods] = useState<Record<number, InvitePeriod>>(
    {},
  );

  const single: Partial<JobInvite> = {
    ...form,
    salaryMin: normalizeMoney(form.salaryMin) || undefined,
    salaryMax: normalizeMoney(form.salaryMax) || undefined,
    schedulePattern: (form.schedulePattern ||
      undefined) as JobInvite["schedulePattern"],
    categoryId: form.categoryId || undefined,
  };
  const missing = missingInviteFields(single);

  const parsed = useMemo(
    () => parseInviteRows(rowsText, categories, bulkPeriod),
    [rowsText, categories, bulkPeriod],
  );
  const rows = parsed.map((r) => ({
    ...r,
    invite: {
      ...r.invite,
      salaryPeriod: rowPeriods[r.row] ?? r.invite.salaryPeriod ?? bulkPeriod,
    },
  }));
  const readyRows = rows.filter(
    (r) => missingInviteFields(r.invite).length === 0,
  );

  const set = (k: keyof typeof form) => (v: string | boolean) => {
    setMade(null);
    setForm((f) => ({ ...f, [k]: v }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{s.employerLanguage}</span>
        {(["uz", "ru"] as const).map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => {
              if (l !== lang) setMade(null);
              setLang(l);
            }}
            aria-pressed={lang === l}
            className={
              lang === l
                ? "bg-foreground text-background h-8 rounded-full px-3 text-xs font-semibold"
                : "border-border text-foreground h-8 rounded-full border px-3 text-xs"
            }
          >
            {l === "uz" ? "Oʻzbekcha" : "Русский"}
          </button>
        ))}
      </div>

      {/* One vacancy */}
      <section className="border-border bg-card rounded-xl border p-4">
        <h2 className="text-foreground mb-1 text-sm font-semibold">
          {s.singleTitle}
        </h2>
        <p className="text-muted-foreground mb-4 text-xs">{s.singleHint}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="text-muted-foreground">{s.title} *</span>
            <input
              className={inputClass}
              value={form.title}
              maxLength={120}
              onChange={(e) => set("title")(e.target.value)}
              placeholder="Omborchi"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground">{s.category} *</span>
            <select
              className={inputClass}
              value={form.categoryId}
              onChange={(e) => set("categoryId")(e.target.value)}
            >
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground">{s.city} *</span>
            <input
              className={inputClass}
              value={form.city}
              maxLength={80}
              onChange={(e) => set("city")(e.target.value)}
              placeholder="Toshkent"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground">{s.salaryFrom} *</span>
            <input
              className={inputClass}
              value={form.salaryMin}
              inputMode="numeric"
              onChange={(e) => set("salaryMin")(e.target.value)}
              placeholder="5 000 000"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground">{s.salaryTo}</span>
            <input
              className={inputClass}
              value={form.salaryMax}
              inputMode="numeric"
              onChange={(e) => set("salaryMax")(e.target.value)}
              placeholder="7 000 000"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground">{t("salaryPeriod")}</span>
            <PeriodSelect
              value={form.salaryPeriod}
              onChange={set("salaryPeriod")}
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground">{s.schedule}</span>
            <select
              className={inputClass}
              value={form.schedulePattern}
              onChange={(e) => set("schedulePattern")(e.target.value)}
            >
              <option value="">—</option>
              {INVITE_SCHEDULES.filter((x) => x !== "custom").map((x) => (
                <option key={x} value={x}>
                  {x.replace("_", "/")}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="text-muted-foreground">{s.phone}</span>
            <input
              className={inputClass}
              value={form.contactPhone}
              inputMode="tel"
              onChange={(e) => set("contactPhone")(e.target.value)}
              placeholder="+998 90 123 45 67"
            />
          </label>
          <label className="text-foreground flex items-center gap-2 text-xs sm:col-span-2">
            <input
              type="checkbox"
              checked={form.nightShift}
              onChange={(e) => set("nightShift")(e.target.checked)}
            />
            {s.nightShift}
          </label>
          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="text-muted-foreground">{s.description}</span>
            <textarea
              className={`${inputClass} h-28 py-2`}
              value={form.description}
              maxLength={2000}
              onChange={(e) => set("description")(e.target.value)}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={missing.length > 0}
            onClick={() =>
              setMade({
                title: form.title.trim(),
                link: inviteLink(origin, lang, single as JobInvite),
              })
            }
            className="bg-primary text-primary-foreground h-9 rounded-lg px-4 text-sm font-semibold disabled:opacity-50"
          >
            {s.make}
          </button>
          {missing.length > 0 ? (
            <span className="text-muted-foreground text-xs">
              {s.needs}: {missing.map((m) => FIELD_LABEL[m]).join(", ")}
            </span>
          ) : null}
        </div>
        {made ? (
          <div className="border-border mt-4 space-y-3 rounded-lg border p-3">
            <p className="text-muted-foreground text-xs break-all">
              {made.link}
            </p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={made.link} label={s.copyLink} />
              <CopyButton
                text={message(lang, made.title, made.link)}
                label={s.copyMessage}
              />
              <a
                href={made.link}
                target="_blank"
                rel="noreferrer"
                className="text-foreground inline-flex h-8 items-center rounded-lg px-2.5 text-xs underline"
              >
                {s.open}
              </a>
            </div>
          </div>
        ) : null}
      </section>

      {/* Many vacancies from a spreadsheet */}
      <section className="border-border bg-card rounded-xl border p-4">
        <h2 className="text-foreground mb-1 text-sm font-semibold">
          {s.bulkTitle}
        </h2>
        <p className="text-muted-foreground mb-3 text-xs">{s.bulkHint}</p>
        <label className="mb-3 block space-y-1 text-xs sm:max-w-xs">
          <span className="text-muted-foreground">{s.bulkPeriod}</span>
          <PeriodSelect
            value={bulkPeriod}
            onChange={(period) => {
              setBulkPeriod(period);
              setRowPeriods({});
            }}
          />
        </label>
        <textarea
          aria-label={s.bulkTitle}
          className={`${inputClass} h-36 py-2 font-mono text-xs`}
          value={rowsText}
          onChange={(e) => {
            // A new paste can put a different vacancy on the same line.
            setRowPeriods({});
            setRowsText(e.target.value);
          }}
          placeholder={
            "Omborchi\tLogistika va ombor\tToshkent\t5 000 000\t7 000 000\t+998901234567\t6/1, tushlik bepul"
          }
        />
        {rows.length > 0 ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
              <span className="text-muted-foreground">
                {s.bulkCount(readyRows.length, rows.length)}
              </span>
              {readyRows.length > 0 ? (
                <CopyButton
                  label={s.copyAll}
                  text={readyRows
                    .map((r) => {
                      const link = inviteLink(
                        origin,
                        lang,
                        r.invite as JobInvite,
                      );
                      return `${r.invite.title}\t${r.invite.contactPhone ?? ""}\t${link}`;
                    })
                    .join("\n")}
                />
              ) : null}
            </div>
            <ul className="divide-border mt-3 divide-y text-xs">
              {rows.map((r) => {
                const miss = missingInviteFields(r.invite);
                const link = miss.length
                  ? null
                  : inviteLink(origin, lang, r.invite as JobInvite);
                return (
                  <li
                    key={r.row}
                    className="flex flex-wrap items-center gap-2 py-2"
                  >
                    <span className="text-muted-foreground w-8">#{r.row}</span>
                    <span className="text-foreground min-w-0 flex-1 truncate">
                      {r.invite.title || "—"}
                    </span>
                    <div className="w-28">
                      <PeriodSelect
                        row={r.row}
                        value={r.invite.salaryPeriod}
                        onChange={(period) =>
                          setRowPeriods((prev) => ({
                            ...prev,
                            [r.row]: period,
                          }))
                        }
                      />
                    </div>
                    {link ? (
                      <>
                        <CopyButton text={link} label={s.copyLink} />
                        <CopyButton
                          text={message(lang, r.invite.title ?? "", link)}
                          label={s.copyMessage}
                        />
                      </>
                    ) : (
                      <span className="text-destructive">
                        {s.needs}:{" "}
                        {miss
                          .map((m) =>
                            m === "categoryId" && r.category
                              ? `${FIELD_LABEL[m]} «${r.category}»`
                              : FIELD_LABEL[m],
                          )
                          .join(", ")}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </section>
    </div>
  );
}

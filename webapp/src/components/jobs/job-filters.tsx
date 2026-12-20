"use client";

import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { HomePointButton } from "@/components/commute/home-point-button";
import { COMMUTE_RADII_KM, coarse, encodePoint } from "@/lib/commute";
import { useHomePoint } from "@/lib/home-point";
import { placeLabel } from "@/lib/place-label";
import { cn } from "@/lib/utils";
import { UZ_REGIONS } from "@/lib/uz-regions";

const JOB_TYPES = [
  "full_time",
  "part_time",
  "contract",
  "temporary",
  "internship",
  "rotational",
];
const WORKING_MODELS = ["onsite", "remote", "hybrid"];
const EXPERIENCE = ["entry", "mid", "senior", "lead"];
// Blue-collar schedules, as posted ("custom" = negotiable, not filterable).
const SCHEDULES = ["6_1", "5_2", "2_2", "4_4"];
// On/off facets: URL param → label key. Each maps to a JobQuery boolean.
const FLAGS = [
  { param: "formal", key: "formValues.employment_contract" },
  { param: "night", key: "nightShift" },
  { param: "women", key: "womenFriendly" },
  { param: "disability", key: "disabilityFriendly" },
  { param: "verified", key: "verifiedOnly" },
  { param: "salaryShown", key: "salaryShownOnly" },
];
const POSTED = [
  { value: "1", key: "last24h" },
  { value: "3", key: "last3days" },
  { value: "7", key: "last7days" },
  { value: "30", key: "last30days" },
];

// Params this panel owns — "Clear" resets exactly these (keeps q + category).
const OWNED = [
  "schedule",
  ...FLAGS.map((f) => f.param),
  "workingModel",
  "jobType",
  "experienceLevel",
  "city",
  "region",
  "salaryMin",
  "currency",
  "postedWithin",
  "r",
];

export function JobFilters() {
  const t = useTranslations("jobs");
  const locale = useLocale();
  const tm = useTranslations("commute");
  const { urlPoint } = useHomePoint();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.replace(`${pathname}?${next.toString()}`);
  }

  /** Toggles a single-select param: clicking the active value clears it. */
  function toggle(key: string, value: string) {
    update({ [key]: params.get(key) === value ? "" : value });
  }

  function clearAll() {
    update(Object.fromEntries(OWNED.map((k) => [k, ""])));
  }

  const currency = params.get("currency") ?? "UZS";
  const activeCount = OWNED.filter((k) => params.get(k)).length;

  return (
    <div className="bg-card rounded-3xl p-4 sm:p-5">
      {/* One header row. On phones the title itself is the toggle — it used
          to be a "Filters" heading with a second "Filters" button beside it. */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="text-foreground -my-2 flex flex-1 items-center gap-2 py-2 text-left font-semibold lg:pointer-events-none"
        >
          <SlidersHorizontal className="size-4" />
          {t("filters")}
          {activeCount > 0 ? (
            <span className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background rounded-full px-1.5 text-xs font-bold">
              {activeCount}
            </span>
          ) : null}
          <ChevronDown
            className={cn(
              "text-muted-foreground ml-auto size-4 transition-transform lg:hidden",
              open && "rotate-180",
            )}
          />
        </button>
        {activeCount > 0 ? (
          <button
            type="button"
            onClick={clearAll}
            className="text-primary-ink inline-flex shrink-0 items-center gap-1 text-sm font-medium hover:underline"
          >
            <X className="size-3.5" />
            {t("clear")}
          </button>
        ) : null}
      </div>

      <div className={cn("mt-5 space-y-6", open ? "block" : "hidden lg:block")}>
        {/* Distance from home leads the panel: the commute is the question
            this product answers first. The URL carries the coarse point. */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground text-sm font-medium">
              {tm("radiusTitle")}
            </p>
            <HomePointButton
              className="min-h-9 px-3 text-xs"
              // A moved home re-centres an active radius / nearest search.
              onSaved={(p) => {
                if (params.get("near"))
                  update({ near: encodePoint(coarse(p)) });
              }}
            />
          </div>
          {urlPoint ? (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={!params.get("r")}
                  onClick={() => update({ r: "" })}
                  className={chipCls(!params.get("r"))}
                >
                  {tm("radiusAny")}
                </button>
                {COMMUTE_RADII_KM.map((km) => {
                  const on = params.get("r") === String(km);
                  return (
                    <button
                      key={km}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        update(
                          on
                            ? { r: "" }
                            : { r: String(km), near: encodePoint(urlPoint) },
                        )
                      }
                      className={chipCls(on)}
                    >
                      {tm("radiusWithin", { km })}
                    </button>
                  );
                })}
              </div>
              {params.get("r") ? (
                <p className="text-muted-foreground mt-2 text-xs">
                  {tm("radiusPinnedOnly")}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-muted-foreground text-xs">
              {tm("radiusNeedsHome")}
            </p>
          )}
        </div>

        <ChipGroup
          label={t("schedule")}
          active={params.get("schedule")}
          options={SCHEDULES.map((v) => ({
            value: v,
            label: v.replace("_", "/"),
          }))}
          onToggle={(v) => toggle("schedule", v)}
        />

        <div>
          <p className="text-muted-foreground mb-2 text-sm font-medium">
            {t("conditions")}
          </p>
          {/* Yes/no conditions read as a checklist, not another row of
              pills: each one narrows the list on its own. */}
          <ul className="-mx-2 flex flex-col">
            {FLAGS.map((f) => {
              const on = params.get(f.param) === "1";
              return (
                <li key={f.param}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => update({ [f.param]: on ? "" : "1" })}
                    className="hover:bg-muted flex min-h-10 w-full items-center gap-3 rounded-xl px-2 text-left text-sm transition-colors"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                        on
                          ? "border-ink dark:border-foreground bg-ink text-ink-foreground dark:bg-foreground dark:text-background"
                          : "border-foreground/25 bg-card",
                      )}
                    >
                      {on ? (
                        <Check className="size-3.5" strokeWidth={3} />
                      ) : null}
                    </span>
                    <span className={cn(on && "font-medium")}>{t(f.key)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <ChipGroup
          label={t("jobType")}
          active={params.get("jobType")}
          options={JOB_TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }))}
          onToggle={(v) => toggle("jobType", v)}
        />

        <ChipGroup
          label={t("experience")}
          active={params.get("experienceLevel")}
          options={EXPERIENCE.map((v) => ({
            value: v,
            label: t(`exp.${v}`),
          }))}
          onToggle={(v) => toggle("experienceLevel", v)}
        />

        <div>
          <p className="text-muted-foreground mb-2 text-sm font-medium">
            {t("region")}
          </p>
          {/* The 14 regions, not the cities vacancies happen to name: imported
              adverts spell one town many ways ("Toshkent", "Ташкент", …). */}
          <select
            value={params.get("region") ?? ""}
            onChange={(e) => update({ region: e.target.value, city: "" })}
            aria-label={t("region")}
            className="border-border bg-card text-foreground focus-visible:ring-ring h-11 w-full rounded-full border px-4 text-sm focus-visible:ring-2 focus-visible:outline-none"
          >
            <option value="">{t("allRegions")}</option>
            {UZ_REGIONS.map((r) => (
              <option key={r} value={r}>
                {placeLabel(locale, r).name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-muted-foreground text-sm font-medium">
              {t("salary")}
            </p>
            <div className="bg-muted inline-flex items-center rounded-full p-0.5 text-xs font-semibold">
              {["UZS", "USD"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => update({ currency: c === "UZS" ? "" : c })}
                  className={cn(
                    "rounded-full px-2.5 py-1 transition-colors",
                    currency === c
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground",
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            defaultValue={params.get("salaryMin") ?? ""}
            placeholder={t("salaryMin")}
            aria-label={t("salaryMin")}
            onBlur={(e) => update({ salaryMin: e.target.value.trim() })}
            onKeyDown={(e) => {
              if (e.key === "Enter")
                update({ salaryMin: e.currentTarget.value.trim() });
            }}
            className="border-border bg-card text-foreground placeholder:text-muted-foreground focus-visible:ring-ring h-11 w-full rounded-full border px-4 text-sm focus-visible:ring-2 focus-visible:outline-none"
          />
        </div>

        <ChipGroup
          label={t("workingModel")}
          active={params.get("workingModel")}
          options={WORKING_MODELS.map((v) => ({
            value: v,
            label: t(`model.${v}`),
          }))}
          onToggle={(v) => toggle("workingModel", v)}
        />

        <ChipGroup
          label={t("postedWithin")}
          active={params.get("postedWithin")}
          options={POSTED.map((p) => ({ value: p.value, label: t(p.key) }))}
          onToggle={(v) => toggle("postedWithin", v)}
        />
      </div>
    </div>
  );
}

function ChipGroup({
  label,
  active,
  options,
  onToggle,
}: {
  label: string;
  active: string | null;
  options: { value: string; label: string }[];
  onToggle: (value: string) => void;
}) {
  return (
    <div>
      <p className="text-muted-foreground mb-2 text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = active === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(o.value)}
              className={chipCls(on)}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function chipCls(on: boolean): string {
  return cn(
    "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
    on
      ? "border-ink dark:border-foreground bg-ink text-ink-foreground dark:bg-foreground dark:text-background"
      : "border-border bg-card text-foreground hover:border-foreground/40",
  );
}

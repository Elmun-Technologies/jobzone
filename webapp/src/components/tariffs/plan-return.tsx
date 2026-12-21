"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { analyticsAllowed, subscribeConsent } from "@/lib/consent";
import { track } from "@/lib/analytics/track";
import { groupNumber, uzsLabel } from "@/lib/format";
import { hiringCopy } from "@/components/hiring/copy";
import { hiringReturn } from "@/lib/plan-advice";
type Option = {
  code: string;
  name: string;
  durationDays: number;
  price: number;
};
export function PlanReturn({ options }: { options: Option[] }) {
  const locale = useLocale(),
    t = hiringCopy(locale);
  const [code, pick] = useState(""),
    [count, setCount] = useState("1"),
    [saving, setSaving] = useState("");
  const selected = options.find((p) => p.code === code) ?? options[0];
  const [arm, setArm] = useState<"a" | "b" | null>(null);
  // Only the wording of the disclosure changes. Keep the same price, limits
  // and checkout. Nothing is persisted between visits.
  const eligible = !!selected;
  const title = useRef<HTMLElement>(null);
  const opened = useRef(false);
  const seen = useRef(false);
  const cohort = useRef<"a" | "b" | null>(null);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_YOLLA_ROI_EXPERIMENT !== "1" || !eligible)
      return;
    const check = () => {
      if (!analyticsAllowed()) {
        cohort.current = null;
        opened.current = false;
        seen.current = false;
        setArm(null);
        return;
      }
      cohort.current ??= Math.random() < 0.5 ? "a" : "b";
      setArm(cohort.current);
    };
    check();
    return subscribeConsent(check);
  }, [eligible]);
  useEffect(() => {
    if (
      !eligible ||
      !arm ||
      !title.current ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          !entries.some(
            (e) => e.isIntersecting && e.intersectionRatio >= 0.5,
          ) ||
          seen.current ||
          !analyticsAllowed()
        )
          return;
        seen.current = true;
        track("roi_impression", { variant: arm });
        observer.disconnect();
      },
      { threshold: 0.5 },
    );
    observer.observe(title.current);
    return () => observer.disconnect();
  }, [arm, eligible]);
  if (!selected) return null;
  const result = hiringReturn(selected.price, count, saving);
  const money = (v: number) => groupNumber(v) + " " + uzsLabel(locale);
  return (
    <details
      className="bg-card border-border mt-5 rounded-3xl border p-5"
      onToggle={(e) => {
        if (
          !e.currentTarget.open ||
          !arm ||
          opened.current ||
          !analyticsAllowed()
        )
          return;
        if (!seen.current) track("roi_impression", { variant: arm });
        seen.current = true;
        opened.current = true;
        track("roi_open", { variant: arm });
      }}
    >
      <summary ref={title} className="cursor-pointer font-semibold">
        {arm === "b" ? t("savingsTitle") : t("roi")}
      </summary>
      <div className="mt-4 grid gap-4 text-sm md:grid-cols-3">
        <label>
          {t("compare")}
          <select
            className="bg-muted mt-2 block w-full rounded-xl p-3"
            value={selected.code}
            onChange={(e) => pick(e.target.value)}
          >
            {options.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name} · {money(p.price)} / {p.durationDays} {t("days")}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("hires")}
          <input
            className="bg-muted mt-2 block w-full rounded-xl p-3"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={count}
            onChange={(e) => {
              if (/^\d{0,4}$/.test(e.target.value)) setCount(e.target.value);
            }}
          />
        </label>
        <label>
          {t("savings")}
          <input
            className="bg-muted mt-2 block w-full rounded-xl p-3"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={saving}
            onChange={(e) => {
              if (/^\d{0,10}$/.test(e.target.value)) setSaving(e.target.value);
            }}
          />
        </label>
      </div>
      <p aria-live="polite" className="mt-3">
        {t("result")} ·{" "}
        <strong>
          {result ? money(result.net) + " · ROI " + result.roi + "%" : "—"}
        </strong>
      </p>
    </details>
  );
}

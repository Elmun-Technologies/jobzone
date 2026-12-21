"use client";

import { ChevronDown, Globe2, LocateFixed, MapPin, X } from "lucide-react";
import { placeLabel } from "@/lib/place-label";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocalArea } from "@/lib/use-local-area";
import { areaValue } from "@/lib/local-area";
import { districtsFor, UZ_REGION_NAMES } from "@/lib/uz-districts";

export function LocalAreaPicker() {
  const t = useTranslations("localArea");
  const locale = useLocale();
  const { area, mode, fromProfile } = useLocalArea();
  const [open, setOpen] = useState(false);
  const label = area
    ? [
        area.district && area.district !== area.region
          ? placeLabel(locale, area.district).name
          : null,
        placeLabel(locale, area.region).name,
      ]
        .filter(Boolean)
        .join(", ")
    : t(mode === "all" ? "all" : "pick");
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="bg-background/90 text-foreground border-border hover:border-primary-ink inline-flex min-h-10 max-w-full items-center gap-2 rounded-full border px-3 text-sm font-semibold shadow-sm backdrop-blur transition-colors"
      >
        <MapPin aria-hidden className="text-primary-ink size-4 shrink-0" />
        <span className="truncate">{label}</span>
        {fromProfile && (
          <span className="text-muted-foreground text-xs">{t("profile")}</span>
        )}
        <ChevronDown aria-hidden className="size-3.5 shrink-0" />
      </button>
      {open &&
        createPortal(
          <AreaDialog close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}

function AreaDialog({ close }: { close: () => void }) {
  const t = useTranslations("localArea");
  const locale = useLocale();
  const { mode, area, choose, detect, status, fromProfile } = useLocalArea();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [region, setRegion] = useState(area?.region ?? "");
  const [district, setDistrict] = useState(area?.district ?? "");
  const [attempt, setAttempt] = useState(false);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const busy = status === "looking";
  const selectClass =
    "border-border bg-background text-foreground mt-1 h-12 w-full rounded-xl border px-3 text-base disabled:opacity-60";
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      className="border-border bg-background text-foreground fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,27rem)] overflow-auto rounded-3xl border p-0 shadow-2xl backdrop:bg-black/65"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id={id} className="text-2xl font-semibold tracking-tight">
            {t("heading")}
          </h2>
          <button
            className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-full"
            type="button"
            onClick={close}
            aria-label={t("close")}
          >
            <X className="size-5" />
          </button>
        </div>
        <p className="text-muted-foreground mt-2 text-sm">{t("body")}</p>
        <button
          type="button"
          className="bg-primary text-primary-foreground mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-70"
          disabled={busy}
          onClick={async () => {
            setAttempt(true);
            if (await detect()) close();
          }}
        >
          <LocateFixed className="size-5" aria-hidden />
          {t(busy ? "looking" : "useDevice")}
        </button>
        <p className="text-muted-foreground mt-2 text-xs">{t("privacy")}</p>
        {attempt && !busy && status !== "idle" && (
          <p role="alert" className="mt-3 text-sm font-medium">
            {t(status)}
          </p>
        )}
        <div className="border-border mt-5 space-y-3 border-t pt-4">
          <label className="block text-sm font-semibold">
            {t("region")}
            <select
              value={region}
              className={selectClass}
              onChange={(e) => {
                setRegion(e.target.value);
                setDistrict("");
              }}
            >
              <option value="">{t("select")}</option>
              {UZ_REGION_NAMES.map((name) => (
                <option key={name} value={name}>
                  {placeLabel(locale, name).name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            {t("district")}
            <select
              value={district}
              disabled={!region}
              className={selectClass}
              onChange={(e) => setDistrict(e.target.value)}
            >
              <option value="">{t("anyDistrict")}</option>
              {districtsFor(region).map((d) => (
                <option key={d} value={d}>
                  {placeLabel(locale, d).name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!region}
            onClick={() => {
              choose(areaValue(region, district || null));
              close();
            }}
            className="bg-foreground text-background min-h-12 w-full rounded-full px-4 text-sm font-semibold disabled:opacity-40"
          >
            {t("apply")}
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            choose(null);
            close();
          }}
          className="hover:bg-muted mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold"
        >
          <Globe2 className="size-4" />
          {t("all")}
        </button>
        <div className="text-muted-foreground mt-2 text-center text-xs">
          {area && (
            <p className="mb-2">
              {t(
                fromProfile ? "profile" : mode === "manual" ? "manual" : "auto",
              )}{" "}
              · {placeLabel(locale, area.region).name}
            </p>
          )}
          <a
            className="underline"
            href="https://data.humdata.org/dataset/cod-ab-uzb"
            rel="noreferrer"
            target="_blank"
          >
            HDX COD-AB (OCHA) 2026
          </a>{" "}
          ·{" "}
          <a
            href="https://creativecommons.org/licenses/by/3.0/igo/"
            rel="noreferrer"
            target="_blank"
            className="underline"
          >
            CC BY 3.0 IGO
          </a>
        </div>
      </div>
    </dialog>
  );
}

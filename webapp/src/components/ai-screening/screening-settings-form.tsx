"use client";

import { Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { setJobScreening } from "@/lib/actions/ai-screening";
import { useRouter } from "@/i18n/navigation";

export interface TrackOption {
  code: string;
  name: string;
  competencies: string[];
  testSize: number;
  testMinutes: number;
}

const SHORTLIST_SIZES = [3, 5, 10] as const;

/** A vacancy's AI screening: on or off, the trade, how many to shortlist. */
export function ScreeningSettingsForm({
  jobId,
  tracks,
  initial,
}: {
  jobId: string;
  tracks: TrackOption[];
  initial: { track: string; enabled: boolean; shortlistSize: number };
}) {
  const t = useTranslations("aiScreening");
  const locale = useLocale();
  const router = useRouter();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [track, setTrack] = useState(initial.track);
  const [size, setSize] = useState(initial.shortlistSize);
  const [pending, start] = useTransition();
  const current = tracks.find((x) => x.code === track) ?? tracks[0];
  const sizes = SHORTLIST_SIZES.includes(size as 3 | 5 | 10)
    ? SHORTLIST_SIZES
    : [...SHORTLIST_SIZES, size].sort((a, b) => a - b);

  function save() {
    start(async () => {
      const res = await setJobScreening(
        jobId,
        { track, enabled, shortlistSize: size },
        locale,
      );
      if (res.ok) {
        toast({
          title: t(enabled ? "savedOn" : "savedOff"),
          variant: "success",
        });
        router.refresh();
      } else if (res.error === "locked") {
        toast({
          title: t("errorLocked"),
          description: t("errorLockedHint"),
          variant: "error",
          duration: 10000,
        });
      } else {
        toast({
          title: t(res.error === "disabled" ? "errorDisabled" : "errorFailed"),
          variant: "error",
        });
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-4"
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="accent-foreground size-5 shrink-0"
        />
        <span>
          <span className="text-foreground block text-sm font-semibold">
            {t("settingEnabled")}
          </span>
          <span className="text-muted-foreground block text-sm text-pretty">
            {t("settingEnabledHint")}
          </span>
        </span>
      </label>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-foreground text-sm font-medium">
            {t("settingTrack")}
          </span>
          <select
            value={track}
            onChange={(e) => setTrack(e.target.value)}
            className="border-border bg-background text-foreground h-11 rounded-xl border px-3 text-base sm:text-sm"
          >
            {tracks.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-foreground text-sm font-medium">
            {t("settingShortlist")}
          </span>
          <select
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            className="border-border bg-background text-foreground h-11 rounded-xl border px-3 text-base sm:text-sm"
          >
            {sizes.map((n) => (
              <option key={n} value={n}>
                {t("settingShortlistOption", { count: n })}
              </option>
            ))}
          </select>
        </label>
      </div>

      {current ? (
        <div className="bg-muted/60 rounded-xl p-4 text-sm">
          <p className="text-foreground font-medium">
            {t("trackSteps", {
              count: current.testSize,
              minutes: current.testMinutes,
            })}
          </p>
          {current.competencies.length > 0 ? (
            <p className="text-muted-foreground mt-1 text-pretty">
              {t("trackCompetencies", {
                list: current.competencies.join(", "),
              })}
            </p>
          ) : null}
        </div>
      ) : null}

      <Button type="submit" variant="ink" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        {t("save")}
      </Button>
    </form>
  );
}

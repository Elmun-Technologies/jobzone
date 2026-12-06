"use client";

import { Home, Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { LocationPicker } from "@/components/map/location-picker";
import type { Point } from "@/lib/commute";
import { useHomePoint } from "@/lib/home-point";

/**
 * "Where do you live?" — a pin on the map (or the browser's location, via the
 * picker's own button). Saving keeps the exact point in this browser and, for
 * a signed-in seeker, a ~500 m copy on the profile.
 */
export function HomePointDialog({
  open,
  onClose,
}: {
  open: boolean;
  /** Called with the saved point, or null when closed without saving. */
  onClose: (saved: Point | null) => void;
}) {
  const t = useTranslations("commute");
  const locale = useLocale();
  const { point, set, clear } = useHomePoint();
  // Seeded from the saved point; callers mount the dialog only while open,
  // so each opening starts from the current home.
  const [draft, setDraft] = useState<Point | null>(point);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function save() {
    if (!draft) return;
    setBusy(true);
    await set(draft);
    setBusy(false);
    onClose(draft);
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="home-point-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(null);
      }}
    >
      <div className="bg-background border-border rise-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border p-5 shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background flex size-11 items-center justify-center rounded-2xl">
          <Home className="size-5" aria-hidden />
        </div>
        <h2
          id="home-point-title"
          className="text-foreground mt-3 text-xl font-bold tracking-tight"
        >
          {t("title")}
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">{t("body")}</p>

        <div className="mt-4">
          <LocationPicker
            lat={draft?.lat ?? null}
            lng={draft?.lng ?? null}
            onChange={setDraft}
            locale={locale}
          />
        </div>

        <p className="text-muted-foreground mt-3 flex gap-2 text-xs leading-relaxed">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {t("privacy")}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {point ? (
            <button
              type="button"
              onClick={async () => {
                await clear();
                onClose(null);
              }}
              className="text-destructive min-h-11 basis-full text-left text-sm font-medium hover:underline sm:mr-auto sm:basis-auto"
            >
              {t("remove")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onClose(null)}
            className="border-border text-foreground hover:bg-muted min-h-11 rounded-full border px-5 text-sm font-semibold"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            disabled={!draft || busy}
            onClick={save}
            className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background min-h-11 rounded-full px-6 text-sm font-semibold disabled:opacity-50"
          >
            {t("save")}
          </button>
        </div>
      </div>
    </div>
  );
}

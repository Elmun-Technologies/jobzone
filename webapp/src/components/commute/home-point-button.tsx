"use client";

import { Home, HousePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { Point } from "@/lib/commute";
import { useHomePoint } from "@/lib/home-point";
import { cn } from "@/lib/utils";

import { HomePointDialog } from "./home-point-dialog";

/** "Uyim" / "Uyni belgilang" pill that opens the home-point dialog. */
export function HomePointButton({
  className,
  onSaved,
}: {
  className?: string;
  /** Called with the newly saved home point. */
  onSaved?: (point: Point) => void;
}) {
  const t = useTranslations("commute");
  const { point, owner } = useHomePoint();
  const [open, setOpen] = useState(false);
  const Icon = point ? Home : HousePlus;
  return (
    <>
      <button
        type="button"
        disabled={owner === null}
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors",
          point
            ? "border-foreground bg-foreground text-background"
            : "border-border bg-card text-foreground hover:border-foreground/40",
          className,
        )}
      >
        <Icon className="size-4" aria-hidden />
        {point ? t("chipSet") : t("chipUnset")}
      </button>
      {open ? (
        <HomePointDialog
          key={owner}
          open
          onClose={(saved) => {
            setOpen(false);
            if (saved) onSaved?.(saved);
          }}
        />
      ) : null}
    </>
  );
}

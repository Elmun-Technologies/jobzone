"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { setProfileVisibility } from "@/lib/actions/profile-privacy";

export function PrivacyOption({
  account,
  option,
  value,
}: {
  account: string;
  option: "offers" | "area";
  value: boolean;
}) {
  const t = useTranslations("settings.privacy");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [enabled, setEnabled] = useState(value);
  const router = useRouter();

  async function change() {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      if (await setProfileVisibility(account, option, !enabled)) {
        setEnabled(!enabled);
        router.refresh();
      } else setError(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="border-border border-t py-4" data-visibility={option}>
      <div className="flex items-center justify-between gap-3">
        <h3 id={option + "-label"} className="font-semibold">
          {t(option)}
        </h3>
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          aria-labelledby={option + "-label"}
          aria-describedby={option + "-help"}
          aria-pressed={enabled}
          onClick={change}
          className="bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold disabled:opacity-60"
        >
          {busy ? "…" : t(enabled ? "enabled" : "disabled")}
        </button>
      </div>
      <p id={option + "-help"} className="text-muted-foreground mt-1 text-sm">
        {t(option + "Help")}
      </p>
      {error && (
        <p role="alert" className="text-destructive mt-2 text-sm">
          {t("failed")}
        </p>
      )}
    </div>
  );
}

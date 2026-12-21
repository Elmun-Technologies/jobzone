"use client";

import { useTranslations } from "next-intl";

import { saveConsent } from "@/lib/consent";

/** Stop optional collection immediately and reopen the in-page choice. */
export function CookieSettingsButton({ className }: { className?: string }) {
  const t = useTranslations("consent");
  return (
    <button
      type="button"
      onClick={() => saveConsent(null)}
      className={className}
    >
      {t("settings")}
    </button>
  );
}

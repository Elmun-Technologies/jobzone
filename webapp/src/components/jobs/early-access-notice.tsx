"use client";

import { Hourglass } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { useSession } from "@/components/auth/session-provider";
import { Link } from "@/i18n/navigation";
import { formatDate, tashkentClock } from "@/lib/format";

/**
 * A premium vacancy in its early-access window (0109): only subscribers may
 * apply until `until`, then everyone. The page is prerendered for every
 * visitor, so whether this visitor is a subscriber is asked in the browser;
 * a subscriber never sees the notice. `job_feed` returns `early_access_until`
 * only while the window is open and subscriptions are switched on.
 */
export function EarlyAccessNotice({ until }: { until: string }) {
  const t = useTranslations("tariffs.earlyAccess");
  const { signedIn } = useSession();
  const [subscriber, setSubscriber] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    (async () => {
      try {
        const { createClient } = await import("@/lib/supabase/client");
        const { data } = await createClient().rpc("has_entitlement", {
          p_key: "early_access",
        });
        if (!cancelled && data === true) setSubscriber(true);
      } catch {
        // Keep the notice: the database refuses the application anyway.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  if (subscriber || Date.parse(until) <= now) return null;

  return (
    <div className="border-primary/40 bg-primary/10 mb-8 flex gap-3 rounded-3xl border p-5">
      <Hourglass
        aria-hidden="true"
        className="text-primary-ink mt-0.5 size-5 shrink-0"
      />
      <div className="min-w-0">
        <p className="text-foreground font-semibold">{t("title")}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {t("body", { date: `${formatDate(until)} ${tashkentClock(until)}` })}
        </p>
        <Link
          href="/tariflar?for=seeker"
          className="text-foreground mt-2 inline-block text-sm font-semibold underline underline-offset-2"
        >
          {t("cta")}
        </Link>
      </div>
    </div>
  );
}

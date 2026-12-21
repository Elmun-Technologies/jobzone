"use client";
import { useEffect, useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { useSession } from "@/components/auth/session-provider";
import { createClient } from "@/lib/supabase/client";
import { hiringCopy } from "./copy";
type Status = { code: string | null; earned: boolean };
export function Referral() {
  const t = hiringCopy(useLocale()),
    { userId } = useSession();
  return userId ? <ReferralForm key={userId} t={t} /> : null;
}
function ReferralForm({ t }: { t: ReturnType<typeof hiringCopy> }) {
  const [state, update] = useState<Status | null>(null),
    [error, fail] = useState(false),
    [busy, submit] = useTransition();
  useEffect(() => {
    let active = true;
    void createClient()
      .rpc("referral_status")
      .then(({ data }) => {
        if (active) update(data);
      });
    return () => {
      active = false;
    };
  }, []);
  if (!state) return null;
  function send(action: string, code?: string) {
    submit(async () => {
      try {
        const db = createClient();
        const { error } = await db.rpc("referral_action", {
          p_action: action,
          p_code: code?.trim() || null,
        });
        fail(!!error);
        if (!error) update((await db.rpc("referral_status")).data);
      } catch {
        fail(true);
      }
    });
  }
  return (
    <details className="bg-card mb-5 rounded-2xl p-4">
      <summary className="cursor-pointer font-semibold">
        {state.earned ? t("earned") : t("inviteCode")}
      </summary>
      <p className="text-muted-foreground my-3 text-sm">{t("reward")}</p>
      {!state.earned && (
        <fieldset disabled={busy} className="space-y-3">
          {state.code ? (
            <>
              <code className="block break-all select-all">{state.code}</code>
              <button
                type="button"
                className="underline"
                onClick={() => send("revoke")}
              >
                {t("revoke")}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="underline"
              onClick={() => send("issue")}
            >
              {t("issue")}
            </button>
          )}
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send("redeem", String(new FormData(e.currentTarget).get("code")));
            }}
          >
            <input
              className="border-border min-w-0 flex-1 rounded-lg border px-3 py-2"
              name="code"
              required
              autoComplete="off"
              maxLength={36}
              placeholder={t("inviteCode")}
              aria-label={t("inviteCode")}
            />
            <button className="bg-primary rounded-xl px-3 py-2 text-black">
              {t("redeem")}
            </button>
          </form>
        </fieldset>
      )}
      {error && <p role="alert">{t("invalid")}</p>}
    </details>
  );
}

"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { buttonVariants } from "@/components/ui/button";
export function AdminFactor({ id }: { id?: string }) {
  const t = useTranslations("auth"),
    locale = useLocale(),
    router = useRouter();
  const [factor, setFactor] = useState(id);
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setFailed(false);
    setPending(true);
    try {
      const db = createClient();
      if (!factor) {
        const result = await db.auth.mfa.enroll({
          factorType: "totp",
          issuer: "Yolla",
          friendlyName: "Yolla " + new Date().toISOString(),
        });
        if (result.error) throw result.error;
        setSecret(result.data.totp.secret);
        setFactor(result.data.id);
      } else {
        const result = await db.auth.mfa.challengeAndVerify({
          factorId: factor,
          code,
        });
        if (result.error) throw result.error;
        setCode("");
        setSecret("");
        const check = await db.rpc("admin_assured");
        if (check.error || check.data !== true) throw new Error();
        router.replace("/" + locale + "/admin");
        router.refresh();
      }
    } catch {
      setFailed(true);
      setCode("");
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <h1 className="text-2xl font-semibold">{t("mfaTitle")}</h1>
      {secret && (
        <div>
          {t("mfaHelp")}
          <code className="bg-muted mt-2 block rounded-xl p-3 break-all select-all">
            {secret}
          </code>
        </div>
      )}
      {factor && (
        <label>
          {t("mfaCode")}
          <input
            required
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="bg-background mt-2 block w-full rounded-lg border p-3 text-xl tracking-widest"
          />
        </label>
      )}
      {failed && <p role="alert">{t("mfaError")}</p>}
      <button
        className={buttonVariants({ variant: "ink", size: "lg" })}
        disabled={pending}
      >
        {factor ? t("mfaVerify") : t("mfaSetup")}
      </button>
    </form>
  );
}

"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { normalizeOtpPhone } from "./phone-otp-form";
import { safeNext } from "@/lib/auth/safe-next";
import { buttonVariants } from "@/components/ui/button";
import { FormError } from "./auth-fields";

type Mode =
  | { kind: "recover"; next?: string }
  | {
      kind: "link";
      account: string;
      emailVerified: boolean;
      hasEmail: boolean;
    };
export function RecoveryAccess(props: Mode) {
  const t = useTranslations("auth"),
    locale = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [value, setValue] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<
    "start" | "sent" | "check" | "done" | "sessions"
  >("start");
  const phone = props.kind === "link" && props.emailVerified;
  const title =
    props.kind === "recover"
      ? t("recoverAccount")
      : phone
        ? t("changeLogin")
        : t("linkEmail");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const db = createClient();
      if (props.kind === "recover") {
        const next = safeNext(props.next, "/" + locale + "/account/settings");
        const emailRedirectTo =
          window.location.origin +
          "/auth/callback?next=" +
          encodeURIComponent(next);
        const { error: err } = await db.auth.signInWithOtp({
          email: value.trim(),
          options: { shouldCreateUser: false, emailRedirectTo },
        });
        if (err?.status === 429) {
          setError(t("authWait"));
          return;
        }
        if (err && (!err.status || err.status >= 500)) throw err;
        setStage("sent");
        return;
      }
      const {
        data: { user },
      } = await db.auth.getUser();
      if (!user || user.id !== props.account) throw Error();
      if (!phone) {
        if (user.email || props.hasEmail) throw Error();
        const { error: err } = await db.auth.updateUser(
          { email: value.trim() },
          {
            emailRedirectTo:
              window.location.origin +
              "/auth/callback?next=/" +
              locale +
              "/account/settings",
          },
        );
        if (err) throw err;
        setStage("sent");
        return;
      }
      const normalized = normalizeOtpPhone(value);
      if (!normalized) {
        setError(t("errPhoneInvalid"));
        return;
      }
      if (!user.email_confirmed_at) throw Error();
      if (stage === "start") {
        const { error: err } = await db.auth.updateUser({ phone: normalized });
        if (err) {
          setError(err.status === 429 ? t("authWait") : t("linkConflict"));
          return;
        }
        setStage("check");
        return;
      }
      const result = await db.auth.verifyOtp({
        type: "phone_change",
        phone: normalized,
        token: code.trim(),
      });
      if (result.error) {
        setError(t("errCodeInvalid"));
        return;
      }
      if (result.data.user?.id !== props.account) throw Error();
      setValue("");
      setCode("");
      const revoke = await db.auth.signOut({ scope: "others" });
      setStage(revoke.error ? "sessions" : "done");
    } catch {
      setError(t("errUnknown"));
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="rounded-2xl border p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        {title}
      </summary>
      <p className="text-muted-foreground mt-3 text-sm">
        {props.kind === "recover"
          ? t("recoverHelp")
          : phone
            ? t("changeHelp")
            : t("linkHelp")}
      </p>
      {stage === "sent" || stage === "done" || stage === "sessions" ? (
        <p role="status" className="mt-2 text-sm">
          {stage === "sent"
            ? t("emailNotice")
            : stage === "done"
              ? t("phoneLinked")
              : t("sessionWarning")}
        </p>
      ) : props.kind === "link" && props.hasEmail && !phone ? (
        <p>{t("emailNotice")}</p>
      ) : (
        <form className="mt-3 grid gap-3" onSubmit={submit}>
          <label className="text-sm">
            {stage === "check" ? t("code") : phone ? t("phone") : t("email")}
            <input
              required
              className="bg-background mt-2 block w-full rounded-lg border p-3 text-base"
              disabled={pending}
              autoComplete={
                stage === "check" ? "one-time-code" : phone ? "tel" : "email"
              }
              type={stage === "check" ? "text" : phone ? "tel" : "email"}
              inputMode={stage === "check" ? "numeric" : undefined}
              value={stage === "check" ? code : value}
              onChange={(e) =>
                stage === "check"
                  ? setCode(e.target.value)
                  : setValue(e.target.value)
              }
            />
          </label>
          <FormError message={error || undefined} />
          <button
            disabled={pending}
            className={buttonVariants({ variant: "ink", size: "lg" })}
          >
            {stage === "check"
              ? t("verifyCode")
              : phone
                ? t("sendCode")
                : t("sendLink")}
          </button>
          {stage === "check" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setStage("start");
                setCode("");
                setError("");
              }}
            >
              {t("changeNumber")}
            </button>
          )}
        </form>
      )}
    </details>
  );
}

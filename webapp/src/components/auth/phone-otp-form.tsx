"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { safeNext } from "@/lib/auth/safe-next";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { toE164 } from "@/lib/uz-phone";

import { FormError } from "./auth-fields";

const inputClass =
  "h-11 w-full rounded-lg border border-border bg-background px-3 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Normalize Uzbek local formats ("90 123 45 67", "8 90 123 45 67",
 * "998 90 123 45 67") to "+998901234567" automatically, while still accepting
 * international E.164 numbers ("+7...", "+1..."). Returns null when invalid.
 */
export function normalizeOtpPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("+")) {
    const uz = toE164(trimmed);
    if (uz) return uz;
  }
  const cleaned = trimmed.replace(/(?!^\+)[^\d]/g, "");
  if (!/^\+\d{8,15}$/.test(cleaned)) return null;
  return cleaned;
}

/**
 * Sign in or up via a one-time code delivered as a Telegram message (Telegram
 * Gateway) or a configured SMS fallback.
 * Supabase's own phone-OTP system generates, stores and
 * verifies the code and mints the session — this only asks it to send one and
 * to check what the visitor typed back. A brand-new phone-only account starts
 * as job_seeker by default, same as Google; creating a company later
 * (createCompany) promotes it to employer, same as the other auth paths.
 */
export function PhoneOtpForm({ next }: { next?: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"phone" | "code">("phone");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const lock = useRef(false);
  const [wait, setWait] = useState(0);
  const deadline = useRef(0);
  useEffect(() => {
    function tick() {
      setWait(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
    }
    try {
      const saved = Number(sessionStorage.getItem("yolla.otp.until"));
      if (saved > Date.now() && saved <= Date.now() + 60000)
        deadline.current = saved;
    } catch {}
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  function pause() {
    deadline.current = Date.now() + 60000;
    setWait(60);
    try {
      sessionStorage.setItem("yolla.otp.until", String(deadline.current));
    } catch {}
  }
  async function requestCode() {
    if (lock.current || Date.now() < deadline.current) return;
    const normalized = normalizeOtpPhone(phone);
    if (!normalized) {
      setError(t("errPhoneInvalid"));
      return;
    }
    lock.current = true;
    setPending(true);
    setError(undefined);
    try {
      const { error: issue } = await createClient().auth.signInWithOtp({
        phone: normalized,
      });
      if (issue) {
        if (issue.status === 429) {
          pause();
          setError(t("authWait"));
        } else setError(t("errUnknown"));
        return;
      }
      pause();
      setCode("");
      setPhone(normalized);
      setStage("code");
    } catch {
      setError(t("errUnknown"));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    const token = code.replace(/\D/g, "");
    if (token.length < 4) {
      setError(t("errCodeInvalid"));
      return;
    }
    lock.current = true;
    setPending(true);
    setError(undefined);
    try {
      const supabase = createClient();
      const { error: issue } = await supabase.auth.verifyOtp({
        phone,
        token,
        type: "sms",
      });
      if (issue) {
        setError(
          issue.status === 429
            ? t("authWait")
            : issue.status === 403 || issue.code === "otp_expired"
              ? t("errCodeInvalid")
              : t("errUnknown"),
        );
        return;
      }
      await supabase.rpc("confirm_phone").then(
        () => undefined,
        () => undefined,
      );
      try {
        sessionStorage.removeItem("yolla.otp.until");
      } catch {}
      router.push(safeNext(next, "/" + locale + "/account"));
      router.refresh();
    } catch {
      setError(t("errUnknown"));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  if (stage === "phone") {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void requestCode();
        }}
        className="flex flex-col gap-4"
      >
        <label className="block">
          <span className="text-foreground mb-1 block text-sm font-medium">
            {t("phone")}
          </span>
          <input
            disabled={pending}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            placeholder="+998 90 123 45 67"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
          />
          <span className="text-muted-foreground mt-1 block text-xs">
            {t("otpChannels")}
          </span>
        </label>
        <FormError message={error} />
        <button
          type="submit"
          disabled={pending || wait > 0}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
        >
          {t("sendCode")}
          {wait > 0 && " · " + wait + "s"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={verifyCode} className="flex flex-col gap-4">
      <label className="block">
        <span className="text-foreground mb-1 block text-sm font-medium">
          {t("code")}
        </span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          maxLength={8}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={inputClass}
        />
        <span className="text-muted-foreground mt-1 block text-xs">
          {phone} · {t("otpChannels")}
        </span>
      </label>
      <FormError message={error} />
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ variant: "ink", size: "lg" }))}
      >
        {t("verifyCode")}
      </button>
      <button
        type="button"
        disabled={pending || wait > 0}
        onClick={requestCode}
        className="disabled:text-muted-foreground min-h-11 text-sm font-medium"
      >
        {t("resendOtp")}
        {wait > 0 && " · " + wait + "s"}
      </button>
      <p className="text-muted-foreground text-sm">{t("linkedLogin")}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setStage("phone");
          setCode("");
          setError(undefined);
        }}
        className="text-muted-foreground text-sm hover:underline"
      >
        {t("changeNumber")}
      </button>
    </form>
  );
}

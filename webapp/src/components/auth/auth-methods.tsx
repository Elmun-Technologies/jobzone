"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useState } from "react";

import type { AuthProviders } from "@/lib/auth-providers";

import { GoogleButton } from "./google-button";
import { PhoneOtpForm } from "./phone-otp-form";
import { SignInForm } from "./sign-in-form";
import { SignUpForm } from "./sign-up-form";

/**
 * Auth methods, one at a time.
 *
 * All three used to render stacked with two "or" dividers between them —
 * three complete forms competing on one screen, which is what made sign-up
 * read as cluttered. Telegram OTP leads (it's the primary path in UZ and
 * matches what mobile offers first), Google sits under it as one tap, and
 * email+password is a text link that swaps the form in. Nothing is removed —
 * only one thing is asked at a time.
 *
 * `providers` (from the auth server's settings) hides a method the backend
 * has not switched on, so nobody lands on a raw "provider is not enabled"
 * error. With email the only method left, its form shows straight away.
 */
export function AuthMethods({
  mode,
  next,
  initialRole,
  providers = { email: true, google: true, phone: true },
}: {
  mode: "signIn" | "signUp";
  next?: string;
  initialRole?: string;
  providers?: AuthProviders;
}) {
  const t = useTranslations("auth");
  const emailOnly = providers.email && !providers.google && !providers.phone;
  const [emailOpen, setEmailOpen] = useState(emailOnly);

  return (
    <div className="flex flex-col gap-4">
      {emailOpen ? (
        <>
          {mode === "signUp" ? (
            <SignUpForm next={next} initialRole={initialRole} />
          ) : (
            <SignInForm next={next} />
          )}
          {emailOnly ? null : (
            <button
              type="button"
              onClick={() => setEmailOpen(false)}
              className="text-muted-foreground hover:text-foreground text-sm underline underline-offset-4 transition-colors"
            >
              {t("otherMethods")}
            </button>
          )}
        </>
      ) : (
        <>
          {providers.phone || providers.google ? (
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t.rich("newAccountNotice", {
                terms: (chunks) => (
                  <Link
                    href="/terms"
                    target="_blank"
                    rel="noopener"
                    className="text-primary-ink underline"
                  >
                    {chunks}
                  </Link>
                ),
                privacy: (chunks) => (
                  <Link
                    href="/privacy"
                    target="_blank"
                    rel="noopener"
                    className="text-primary-ink underline"
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          ) : null}
          {providers.phone ? <PhoneOtpForm next={next} /> : null}

          {providers.phone && providers.google ? (
            <div className="text-muted-foreground flex items-center gap-3 text-xs">
              <span className="bg-border h-px flex-1" />
              {t("or")}
              <span className="bg-border h-px flex-1" />
            </div>
          ) : null}

          {providers.google ? <GoogleButton next={next} /> : null}

          {providers.email ? (
            <button
              type="button"
              onClick={() => setEmailOpen(true)}
              className="text-muted-foreground hover:text-foreground text-sm underline underline-offset-4 transition-colors"
            >
              {t("continueWithEmail")}
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

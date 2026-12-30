"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { signUpAction, type AuthFormState } from "@/lib/auth/actions";
import { cn } from "@/lib/utils";

import { EmailPasswordFields, FormError } from "./auth-fields";

export function SignUpForm({
  next = "",
  initialRole = "job_seeker",
}: {
  next?: string;
  initialRole?: string;
}) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    signUpAction,
    {},
  );

  const errorMsg = state.error
    ? state.error === "inUse"
      ? t("errInUse")
      : state.error === "weak"
        ? t("errWeak")
        : state.error === "tos"
          ? t("errTosRequired")
          : t("errUnknown")
    : undefined;

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="role" value={initialRole} />
      <input type="hidden" name="next" value={next} />

      <EmailPasswordFields
        emailLabel={t("email")}
        passwordLabel={t("password")}
      />
      <label className="text-muted-foreground flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="tos"
          required
          className="border-border mt-0.5 size-4 shrink-0 rounded"
        />
        <span>
          {t.rich("agreeTos", {
            terms: (chunks) => (
              <Link
                href="/terms"
                target="_blank"
                className="text-primary-ink font-medium hover:underline"
              >
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link
                href="/privacy"
                target="_blank"
                className="text-primary-ink font-medium hover:underline"
              >
                {chunks}
              </Link>
            ),
          })}
        </span>
      </label>
      <FormError message={errorMsg} />
      <button
        type="submit"
        disabled={pending}
        className={cn(buttonVariants({ variant: "ink", size: "lg" }))}
      >
        {t("createAccount")}
      </button>
    </form>
  );
}

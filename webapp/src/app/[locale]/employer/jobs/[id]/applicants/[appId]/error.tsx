"use client";

import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";

/** Retry re-fetches the server component instead of presenting a blank CV. */
export default function ApplicantError({
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations("common");
  return (
    <Container className="flex flex-col items-center gap-4 py-24 text-center">
      <p role="alert" className="text-foreground text-lg font-semibold">
        {t("resumeLoadError")}
      </p>
      <button
        type="button"
        onClick={unstable_retry}
        className={buttonVariants({ variant: "primary", size: "md" })}
      >
        {t("retry")}
      </button>
    </Container>
  );
}

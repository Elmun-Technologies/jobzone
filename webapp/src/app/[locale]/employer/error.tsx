"use client";

import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";

/** Retry re-fetches server data rather than mistaking a failed read for no data. */
export default function EmployerError({
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations("common");
  return (
    <Container className="flex flex-col items-center gap-4 py-24 text-center">
      <p role="alert" className="text-foreground text-lg font-semibold">
        {t("error")}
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

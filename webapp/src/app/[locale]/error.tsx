"use client";

import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";

/** Error boundary for the locale subtree. */
export default function Error({
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations("common");
  return (
    <Container className="flex flex-col items-center gap-4 py-24 text-center">
      {/* Announced at once (alert), and the page's heading (h1): the error
          replaces the page's own content. */}
      <div role="alert">
        <h1 className="text-foreground text-lg font-semibold">{t("error")}</h1>
      </div>
      <button
        type="button"
        onClick={unstable_retry}
        className={cn(buttonVariants({ variant: "ink", size: "md" }))}
      >
        {t("retry")}
      </button>
    </Container>
  );
}

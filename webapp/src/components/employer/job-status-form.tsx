"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { updateJobStatus, type JobStatusState } from "@/lib/actions/employer";
import { cn } from "@/lib/utils";

/** A status change is confirmed only after the server has updated the row. */
export function JobStatusForm({
  locale,
  jobId,
  action,
  label,
  primary,
}: {
  locale: string;
  jobId: string;
  action: "publish" | "close" | "reopen";
  label: string;
  primary?: boolean;
}) {
  const t = useTranslations("common");
  const [state, submit, pending] = useActionState<JobStatusState, FormData>(
    updateJobStatus,
    {},
  );
  return (
    <form action={submit} className="flex flex-col items-start gap-1">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="action" value={action} />
      <button
        type="submit"
        disabled={pending}
        className={cn(
          "border-border hover:bg-muted rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60",
          primary
            ? "border-ink dark:border-foreground bg-ink text-ink-foreground dark:bg-foreground dark:text-background hover:opacity-90"
            : "text-foreground",
        )}
      >
        {pending ? t("loading") : label}
      </button>
      {state.error ? (
        <span role="alert" className="text-destructive text-xs">
          {t("error")}
        </span>
      ) : null}
    </form>
  );
}

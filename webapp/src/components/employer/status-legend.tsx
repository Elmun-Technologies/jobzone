import { getTranslations } from "next-intl/server";

import { JobStatusPill } from "./job-status-pill";

const STATUSES = ["open", "draft", "closed", "blocked"] as const;

/**
 * "What do the statuses mean?" — one line per vacancy status, so a pill on a
 * row never leaves the employer guessing whether seekers can see the vacancy.
 * Collapsed by default: it is a reference, not a step.
 */
export async function StatusLegend({ className }: { className?: string }) {
  const t = await getTranslations("employer");
  return (
    <details
      className={`border-border bg-card group rounded-2xl border p-4 ${className ?? ""}`}
    >
      <summary className="text-foreground -my-2.5 cursor-pointer py-2.5 text-sm font-semibold select-none">
        {t("statusLegendTitle")}
      </summary>
      <ul className="mt-3 space-y-3">
        {STATUSES.map((s) => (
          <li key={s} className="flex items-start gap-3 text-sm">
            <span className="w-28 shrink-0">
              <JobStatusPill status={s} label={t(`status.${s}`)} />
            </span>
            <span className="text-muted-foreground text-pretty">
              {t(`statusHelp.${s}`)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

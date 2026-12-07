import { Check, X } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { groupNumber, uzsLabel } from "@/lib/format";
import type { RequirementMatch } from "@/lib/requirement-match";
import { cn } from "@/lib/utils";

/**
 * "Match with your requirements · 2 / 3" on the applicant page: one row per
 * requirement the vacancy sets, ticked or crossed from the résumé.
 */
export async function RequirementMatchCard({
  match,
}: {
  match: RequirementMatch;
}) {
  if (match.total === 0) return null;
  const t = await getTranslations("employer.match");
  const tr = await getTranslations("resume");
  const locale = await getLocale();
  const money = (n: number, cur: string) =>
    `${groupNumber(n)} ${cur === "UZS" ? uzsLabel(locale) : cur}`;

  return (
    <section className="border-border bg-card rounded-2xl border p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-foreground text-lg font-bold">{t("title")}</h2>
        <span className="text-foreground text-lg font-bold tabular-nums">
          {t("score", { met: match.met, total: match.total })}
        </span>
      </div>
      <ul className="mt-3 space-y-3">
        {match.rows.map((row) => {
          let label = "";
          let detail = "";
          if (row.key === "skills") {
            label = t("skills");
            detail = t("skillsDetail", { have: row.have, need: row.need });
          } else if (row.key === "languages") {
            label = t("languages");
            detail = t("languagesDetail", { have: row.have, need: row.need });
            if (row.missing.length > 0) {
              const list = row.missing
                .map((c) => (tr.has(`lang.${c}`) ? tr(`lang.${c}`) : c))
                .join(", ");
              detail += ` · ${t("languagesMissing", { list })}`;
            }
          } else {
            label = t("pay");
            const want = money(row.want, row.currency);
            const offer = money(row.offer, row.currency);
            detail = row.met
              ? t("payMet", { want, offer })
              : t("payOver", { want, offer });
          }
          return (
            <li key={row.key} className="flex items-start gap-3 text-sm">
              <span
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                  row.met
                    ? "bg-ink text-ink-foreground dark:bg-foreground dark:text-background"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {row.met ? (
                  <Check className="size-3" />
                ) : (
                  <X className="size-3" />
                )}
              </span>
              <span>
                <span className="text-foreground block font-semibold">
                  {label}
                </span>
                <span className="text-muted-foreground block">{detail}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground mt-3 text-xs text-pretty">
        {t("note")}
      </p>
    </section>
  );
}

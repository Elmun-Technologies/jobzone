import { Check, ChevronRight } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export interface GettingStartedState {
  hasLogo: boolean;
  hasAbout: boolean;
  hasPublished: boolean;
}

/**
 * The employer's first steps, in order, each with why it matters. Every item
 * is computed from their real data, so a tick means it is done; the block
 * disappears once all of them are.
 */
export async function GettingStarted({
  state,
}: {
  state: GettingStartedState;
}) {
  const t = await getTranslations("employer.start");
  const items = [
    { key: "company", done: true, href: "/employer/company/edit" },
    { key: "logo", done: state.hasLogo, href: "/employer/company/edit" },
    { key: "about", done: state.hasAbout, href: "/employer/company/edit" },
    { key: "post", done: state.hasPublished, href: "/employer/jobs/new" },
  ] as const;
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;
  const nextKey = items.find((i) => !i.done)?.key;

  return (
    <section className="border-border bg-card mt-6 rounded-2xl border p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-foreground text-lg font-bold">{t("title")}</h2>
        <span className="text-muted-foreground text-sm">
          {t("progress", { done, total: items.length })}
        </span>
      </div>
      <div className="bg-muted mt-3 h-1.5 overflow-hidden rounded-full">
        <div
          className="bg-ink dark:bg-primary h-full rounded-full"
          style={{ width: `${(done / items.length) * 100}%` }}
        />
      </div>
      <ol className="mt-4 space-y-2">
        {items.map((item, i) => {
          const isNext = item.key === nextKey;
          const body = (
            <>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  item.done
                    ? "bg-muted text-foreground"
                    : isNext
                      ? "bg-ink text-ink-foreground dark:bg-foreground dark:text-background"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {item.done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block font-semibold",
                    item.done
                      ? "text-muted-foreground line-through"
                      : "text-foreground",
                  )}
                >
                  {t(`${item.key}.title`)}
                </span>
                {!item.done ? (
                  <span className="text-muted-foreground block text-sm text-pretty">
                    {t(`${item.key}.why`)}
                  </span>
                ) : null}
              </span>
              {!item.done ? (
                <ChevronRight className="text-muted-foreground size-4 shrink-0" />
              ) : null}
            </>
          );
          return (
            <li key={item.key}>
              {item.done ? (
                <div className="flex items-center gap-3 rounded-xl p-2">
                  {body}
                </div>
              ) : (
                <Link
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3 rounded-xl p-2 transition-colors",
                    isNext ? "bg-muted" : "hover:bg-muted",
                  )}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

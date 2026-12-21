import { Briefcase, MapPin, Megaphone, MonitorSmartphone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Link } from "@/i18n/navigation";
import { groupNumber, uzsLabel } from "@/lib/format";
import { LISTING_TIERS } from "@/lib/listing-tiers";
import { cn } from "@/lib/utils";

export interface PreviewData {
  title: string;
  category: string | null;
  companyName: string | null;
  salary: string | null;
  location: string | null;
  hasPin: boolean;
  employment: string[];
  flags: string[];
  description: string;
  requirements: string;
  responsibilities: string;
  benefits: string;
  phone: string | null;
  screeningCount: number;
}

/** Render a newline-separated block as a bullet list, or a paragraph if it's
 * a single line. Empty → nothing. */
function PreviewBlock({ heading, body }: { heading: string; body: string }) {
  const lines = body
    .split("\n")
    .map((l) => l.trim().replace(/^[-•*]\s*/, ""))
    .filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <section>
      <h4 className="text-foreground mb-2 text-sm font-bold tracking-wide uppercase">
        {heading}
      </h4>
      {lines.length === 1 ? (
        <p className="text-foreground/90 text-sm leading-relaxed">{lines[0]}</p>
      ) : (
        <ul className="space-y-1.5">
          {lines.map((l, i) => (
            <li
              key={i}
              className="text-foreground/90 flex gap-2 text-sm leading-relaxed"
            >
              <span className="text-primary-ink mt-1.5 size-1.5 shrink-0 rounded-full bg-current" />
              <span>{l}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Read-only "how it will look" preview, built from the current form values —
 * mirrors a real, professional job posting so the employer sees exactly what
 * a candidate will. */
export function JobPreview({ data }: { data: PreviewData }) {
  const t = useTranslations("employer");
  const tp = useTranslations("employer.post");
  const labels = {
    description: t("jobDescription"),
    responsibilities: tp("responsibilities"),
    requirements: tp("requirements"),
    benefits: tp("benefits"),
    screening: tp("previewScreening", {
      n: data.screeningCount,
    }),
    phone: tp("contactPhone"),
    unnamed: tp("previewUntitled"),
    showFull: tp("previewShowFull"),
    showLess: tp("previewShowLess"),
  };
  const anyBody =
    data.description ||
    data.responsibilities ||
    data.requirements ||
    data.benefits;
  const metaChips = [data.category, ...data.employment].filter(
    Boolean,
  ) as string[];
  // Long postings are collapsed to a teaser with a fade + "show full" toggle,
  // so the preview reads like the real (candidate-facing) truncated card.
  const bodyLen =
    (data.description?.length ?? 0) +
    (data.responsibilities?.length ?? 0) +
    (data.requirements?.length ?? 0) +
    (data.benefits?.length ?? 0);
  const collapsible = bodyLen > 320;
  const [expanded, setExpanded] = useState(false);
  const showFade = collapsible && !expanded;

  return (
    <div>
      <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {tp("previewTitle")}
      </p>
      <p className="text-muted-foreground mt-1 mb-4 text-sm">
        {tp("previewSub")}
      </p>

      <article className="border-border bg-card overflow-hidden rounded-2xl border">
        {/* Header band */}
        <header className="border-border border-b p-6">
          <h3 className="text-foreground text-2xl font-bold">
            {data.title || labels.unnamed}
          </h3>
          <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {data.companyName ? (
              <span className="text-foreground font-semibold">
                {data.companyName}
              </span>
            ) : null}
            {data.companyName && data.location ? <span>·</span> : null}
            {data.location ? <span>📍 {data.location}</span> : null}
          </div>
          {data.salary ? (
            <p className="text-foreground mt-3 text-lg font-bold tabular-nums">
              {data.salary}
            </p>
          ) : null}
          {metaChips.length || data.flags.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {metaChips.map((chip, i) => (
                <span
                  key={`m${i}`}
                  className="border-border bg-muted text-foreground rounded-full border px-3 py-1 text-xs font-medium"
                >
                  {chip}
                </span>
              ))}
              {data.flags.map((chip, i) => (
                <span
                  key={`f${i}`}
                  className="bg-muted text-foreground rounded-full px-3 py-1 text-xs font-medium"
                >
                  {chip}
                </span>
              ))}
            </div>
          ) : null}
        </header>

        {/* Body — collapsed to a teaser with a fade until "show full". */}
        {anyBody ? (
          <div className="relative">
            <div
              className={cn(
                "space-y-6 p-6",
                showFade && "max-h-72 overflow-hidden",
              )}
            >
              <PreviewBlock
                heading={labels.description}
                body={data.description}
              />
              <PreviewBlock
                heading={labels.responsibilities}
                body={data.responsibilities}
              />
              <PreviewBlock
                heading={labels.requirements}
                body={data.requirements}
              />
              <PreviewBlock heading={labels.benefits} body={data.benefits} />
            </div>
            {collapsible ? (
              <div
                className={cn(
                  "flex justify-center pb-4",
                  showFade &&
                    "from-card absolute inset-x-0 bottom-0 items-end bg-gradient-to-t to-transparent pt-16",
                )}
              >
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="border-border bg-background text-foreground hover:border-foreground/40 rounded-full border px-4 py-1.5 text-sm font-semibold shadow-sm transition-colors"
                >
                  {expanded ? labels.showLess : labels.showFull}
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-muted-foreground p-6 text-sm">
            {tp("noDescription")}
          </p>
        )}

        {/* Footer meta */}
        {data.phone || data.screeningCount > 0 ? (
          <footer className="border-border text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 border-t px-6 py-4 text-sm">
            {data.phone ? (
              <span>
                {labels.phone}:{" "}
                <span className="text-foreground">{data.phone}</span>
              </span>
            ) : null}
            {data.screeningCount > 0 ? <span>{labels.screening}</span> : null}
          </footer>
        ) : null}
      </article>
    </div>
  );
}

/**
 * Where a published vacancy goes, said on the last step before Publish: the
 * site/app feed and the three kinds of Telegram channel (0101). A channel
 * exists only once the team connects it, which the hint says instead of
 * promising one that may not be there.
 */
export function ReachPanel() {
  const tp = useTranslations("employer.post");
  const rows = [
    { Icon: MonitorSmartphone, key: "reachApp" },
    { Icon: Megaphone, key: "reachMain" },
    { Icon: Briefcase, key: "reachTrade" },
    { Icon: MapPin, key: "reachRegion" },
  ] as const;
  return (
    <div className="border-border bg-card mt-4 rounded-2xl border p-4 text-sm">
      <p className="text-foreground font-semibold">{tp("reachTitle")}</p>
      <ul className="mt-2 space-y-1.5">
        {rows.map(({ Icon, key }) => (
          <li key={key} className="text-foreground flex items-center gap-2">
            <Icon className="size-4 shrink-0" />
            {tp(key)}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground mt-2">
        {tp("reachHint")}{" "}
        <Link
          href="/telegram"
          className="text-foreground font-medium underline"
        >
          {tp("reachChannels")}
        </Link>
      </p>
    </div>
  );
}

/** The "before Publish" note: posting is free (and where it will appear), or —
 * only while listing payment is switched on, for a 2nd+ vacancy — a heads-up that the next step is picking a tier and paying
 * with Payme/Click. No wallet: the charge is direct, per listing, on the pay
 * page reached right after Publish. */
export function PaymentPanel({ willCharge }: { willCharge: boolean }) {
  const locale = useLocale();
  const tp = useTranslations("employer.post");

  if (!willCharge) {
    return (
      <div className="border-border bg-muted mt-4 rounded-2xl border p-4 text-sm font-medium">
        {tp("paymentFree")}
      </div>
    );
  }

  // The cheapest tier — the "from" price shown before the picker on the pay page.
  const fromUzs = Math.min(...LISTING_TIERS.map((t) => t.priceUzs));
  return (
    <div className="border-border bg-muted mt-4 rounded-2xl border p-4 text-sm">
      <p className="text-accent-foreground font-medium">
        {tp("paymentTierNext", {
          price: `${groupNumber(fromUzs)} ${uzsLabel(locale)}`,
        })}
      </p>
    </div>
  );
}

import type { Recommendation } from "@/lib/ai-screening";
import { cn } from "@/lib/utils";

const TONE: Record<Recommendation, string> = {
  strong:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  consider: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  weak: "bg-muted text-muted-foreground",
};

/** The agent's recommendation as a pill; the word is the caller's (localized). */
export function RecommendationBadge({
  value,
  label,
  className,
}: {
  value: Recommendation;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-block shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
        TONE[value],
        className,
      )}
    >
      {label}
    </span>
  );
}

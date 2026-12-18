import { cn } from "@/lib/utils";

/**
 * Yolla brand lockup: the pin mark (a map pin with a Y inside) + the "yolla"
 * wordmark in Archivo 900. The mark is theme-aware: ink pin + volt Y on
 * light, volt pin + ink Y on dark, so it stays high-contrast on either
 * surface. Wordmark uses the foreground. The paths are the brand book's 100×100
 * mark; tool/generate_logo.py and app/icon.svg draw the same ones.
 */
export function YollaLogo({
  withWordmark = true,
  className,
}: {
  withWordmark?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <svg
        viewBox="12 2 76 97"
        className="h-8 w-auto shrink-0"
        // With the wordmark beside it the mark is decoration: the visible
        // "yolla" names the link, so the name matches what is on screen.
        {...(withWordmark
          ? { "aria-hidden": true }
          : { role: "img", "aria-label": "Yolla" })}
      >
        <path
          className="fill-[#0a0a0a] dark:fill-[#c7fb00]"
          d="M50 97C41 85 14 66 14 40A36 36 0 1 1 86 40C86 66 59 85 50 97Z"
        />
        <path
          className="stroke-[#c7fb00] dark:stroke-[#0a0a0a]"
          d="M37 25L50 41L63 25M50 41V57"
          fill="none"
          strokeWidth={11}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {withWordmark ? (
        <span className="text-foreground font-logo text-2xl leading-none font-black tracking-[-0.05em]">
          yolla
        </span>
      ) : null}
    </span>
  );
}

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The home page's section head: a numbered eyebrow ("01."), a large light
 * heading and an optional lead, with an action slot on the right.
 */
export function SectionHeading({
  index,
  eyebrow,
  title,
  lead,
  action,
  className,
  tone = "default",
}: {
  index: string;
  eyebrow: string;
  title: string;
  lead?: string;
  action?: ReactNode;
  className?: string;
  tone?: "default" | "onInk";
}) {
  const onInk = tone === "onInk";
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="max-w-2xl">
        <p
          className={cn(
            "text-sm font-medium",
            onInk ? "text-ink-foreground/70" : "text-muted-foreground",
          )}
        >
          <span className={onInk ? "text-ink-accent" : "text-foreground"}>
            {index}
          </span>{" "}
          {eyebrow}
        </p>
        <h2
          className={cn(
            "mt-3 text-[clamp(2rem,4.2vw,3.5rem)] leading-[1.02] font-light tracking-[-0.045em] text-balance",
            onInk ? "text-ink-foreground" : "text-foreground",
          )}
        >
          {title}
        </h2>
        {lead ? (
          <p
            className={cn(
              "mt-4 max-w-xl text-pretty",
              onInk ? "text-ink-foreground/70" : "text-muted-foreground",
            )}
          >
            {lead}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** A full-width white panel on the canvas — the home page's building block. */
export function Panel({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className="mt-2 scroll-mt-20 px-2 sm:mt-3 sm:px-4">
      <div
        className={cn(
          "bg-card mx-auto w-full max-w-7xl rounded-[2rem] p-6 sm:p-10 lg:p-14",
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
}

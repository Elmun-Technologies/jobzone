import { Loader2 } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

/** Centered spinner for loading states. */
export function Spinner({
  className,
  label = "Loading",
}: {
  className?: string;
  /** Screen-reader-only text — pass a localized string from the caller. */
  label?: string;
}) {
  return (
    <div className="flex w-full items-center justify-center py-16">
      <Loader2
        className={cn("text-muted-foreground size-6 animate-spin", className)}
        aria-hidden
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Shimmer placeholder block. */
export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("bg-muted animate-pulse rounded-md", className)}
      {...props}
    />
  );
}

function StateMessage({
  icon,
  title,
  description,
  action,
  framed = false,
  headingLevel,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  framed?: boolean;
  headingLevel?: 1 | 2 | 3;
}) {
  // A state that is the whole page (or a section) titles it as a heading;
  // inside a list it is a plain line.
  const Title = headingLevel ? (`h${headingLevel}` as const) : "p";
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 text-center",
        framed
          ? "border-border bg-card rounded-2xl border px-6 py-12"
          : "py-16",
      )}
    >
      {icon ? (
        <div className="bg-muted text-foreground mb-1 flex size-12 items-center justify-center rounded-2xl [&_svg]:size-5">
          {icon}
        </div>
      ) : null}
      <Title className="text-foreground text-base font-semibold">{title}</Title>
      {description ? (
        <p className="text-muted-foreground max-w-sm text-sm text-pretty">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * Empty-list placeholder, with an optional icon and call-to-action. On the
 * grey page background it sits in a white card ("framed", the default) so
 * it reads as a deliberate state, not a gap; pass `framed={false}` inside
 * a panel that is already white.
 */
export function EmptyState({
  framed = true,
  ...props
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  framed?: boolean;
  headingLevel?: 1 | 2 | 3;
}) {
  return <StateMessage framed={framed} {...props} />;
}

/** Error placeholder with an optional retry action. */
export function ErrorState(props: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  headingLevel?: 1 | 2 | 3;
}) {
  return <StateMessage {...props} />;
}

"use client";

import { Phone } from "lucide-react";

import { track } from "@/lib/analytics/track";
import { cn } from "@/lib/utils";

const base =
  "border-border text-foreground flex items-center justify-center gap-2 rounded-full border py-2.5 text-sm font-semibold";

/**
 * Sanitize a raw phone string into a dialable `tel:` target containing only
 * an optional leading `+` and digits (`0-9`). Returns null if fewer than 3
 * digits remain so malformed strings never emit broken `tel:` links.
 */
export function sanitizeTelHref(raw: string): string | null {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 3) return null;
  return `tel:${hasPlus ? "+" : ""}${digits}`;
}

/**
 * Contact-phone `tel:` link with a client-side `phone_click` funnel event.
 * Wraps the anchor rather than the tel handler itself: we want the OS to
 * dispatch normally (no preventDefault) and the track() call to fire
 * on the tap, whether the OS ends up opening a dialer or not.
 */
export function PhoneLink({
  phone,
  jobId,
  companyId,
  className,
}: {
  phone: string;
  jobId: string;
  companyId: string;
  className?: string;
}) {
  const telHref = sanitizeTelHref(phone);
  if (!telHref) {
    return (
      <div className={cn(base, className)}>
        <Phone className="size-4" />
        {phone}
      </div>
    );
  }
  return (
    <a
      href={telHref}
      onClick={() =>
        track("phone_click", { job_id: jobId, company_id: companyId })
      }
      className={cn(
        base,
        "hover:border-foreground/25 transition-colors",
        className,
      )}
    >
      <Phone className="size-4" />
      {phone}
    </a>
  );
}

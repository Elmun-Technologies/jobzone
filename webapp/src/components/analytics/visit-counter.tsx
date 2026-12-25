"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { subscribeConsent } from "@/lib/consent";
import {
  contactOf,
  flushVisit,
  startVisit,
  visitEvent,
  visitPage,
} from "@/lib/visits/client";

/** Counts the visit, its pages and the contact taps (lib/visits/client.ts).
 * Renders nothing. */
export function VisitCounter() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (last.current === pathname) return;
    startVisit();
    visitPage(pathname, last.current === null);
    last.current = pathname;
  }, [pathname]);

  useEffect(() => subscribeConsent(flushVisit), []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const tap = contactOf(event.target, location.pathname);
      if (tap) visitEvent(tap.kind, tap.jobId);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}

import { visitFromTrack } from "@/lib/visits/client";

import { currentPage } from "./privacy";

const publicEvents = [
  "roi_impression",
  "roi_open",
  "discovery_impression",
  "discovery_open",
  "discovery_refresh",
  "job_view",
  "job_apply_click",
  "job_apply_submit",
  "search_performed",
  "saved_search_created",
  "phone_click",
  "bookmark_added",
] as const;

type EventName =
  | (typeof publicEvents)[number]
  | "signup_complete"
  | "vacancy_post_start"
  | "vacancy_post_complete"
  | "wallet_topup_pending";
type EventProps = Record<string, string | number | boolean | null | undefined>;
type Listener = (name: string, props: EventProps) => void;
const listeners = new Set<Listener>();

export function onPublicEvent(send: Listener) {
  listeners.add(send);
  return () => {
    listeners.delete(send);
  };
}

/** Project rather than redact. Never pass job/company IDs, city, salary,
 * wallet details, free text or arbitrary strings through to a vendor. */
export function track(name: EventName, props: EventProps = {}): void {
  // Our own anonymous counter first (same origin); vendors only below.
  visitFromTrack(name, props);
  if (!currentPage() || !publicEvents.some((event) => event === name)) return;
  const safe: EventProps = {};
  if (name === "roi_impression" || name === "roi_open") {
    if (
      currentPage() !== "/tariflar" ||
      !(props.variant === "a" || props.variant === "b")
    )
      return;
    safe.variant = props.variant;
  }
  if (name.startsWith("discovery_")) {
    if (props.surface === "hero" || props.surface === "grid")
      safe.surface = props.surface;
    for (const key of ["position", "count"]) {
      const n = props[key];
      if (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 24)
        safe[key] = n;
    }
  }
  if (name === "job_apply_click" && typeof props.quick === "boolean")
    safe.quick = props.quick;
  if (name === "search_performed" || name === "saved_search_created") {
    for (const key of [
      "has_query",
      "has_category",
      "has_location",
      "has_job_type",
      "has_city",
    ])
      if (typeof props[key] === "boolean") safe[key] = props[key];
  }
  for (const send of listeners) {
    try {
      send(name, safe);
    } catch {
      /* Optional analytics never block an action. */
    }
  }
}

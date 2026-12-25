import { analyticsAllowed, readConsent } from "@/lib/consent";

import {
  cleanTag,
  isUuid,
  pageKind,
  referrerHost,
  type EventKind,
} from "./source";

/**
 * The website's own visit counter. It answers "where do people come from and
 * what do they do here", never "who is this": the server gets a random id, the
 * referring host, the campaign tags and the kind of page. An account made
 * during the visit keeps the name of the source ("telegram"), not the visit.
 *
 * It is optional analytics, so nothing leaves the page and nothing is stored
 * before the visitor agrees. Until then the arrival waits in memory (the
 * consent bar is answered on some later page, when the referrer would be
 * lost); a refusal, Do Not Track or Global Privacy Control drops it.
 */
const KEY = "yolla:visit";
const ENDPOINT = "/api/visit";
const MAX_WAITING = 40;

type VisitEvent = { k: EventKind; j?: string };

let started = false;
let visitId: string | null = null;
/** The arrival, until the server has been told of it. */
let arrival: object | null = null;
let waiting: VisitEvent[] = [];
let sending: Promise<unknown> | null = null;

function stored(): string | null {
  if (!analyticsAllowed()) return null;
  try {
    const id = sessionStorage.getItem(KEY);
    return isUuid(id) ? id : null;
  } catch {
    return null;
  }
}

/** Coming back from a sign-in is not an arrival. */
const RETURNING = /(^|\.)(accounts\.google\.[a-z.]+|appleid\.apple\.com)$/;

function post(body: object): Promise<unknown> {
  return fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // A tap on "call" or a link must not cancel it.
    keepalive: true,
  }).catch(() => {});
}

/** Sends what waits, once allowed. Called again when the consent changes. */
export function flushVisit(): void {
  if (!visitId) return;
  if (!analyticsAllowed()) {
    if (readConsent() !== "denied") return;
    visitId = null;
    arrival = null;
    waiting = [];
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* Restricted storage. */
    }
    return;
  }
  try {
    // For the tab only, so a visit survives a sign-in through Google.
    sessionStorage.setItem(KEY, visitId);
  } catch {
    /* Private mode: the visit lives in memory. */
  }
  const id = visitId;
  if (arrival) {
    // The server drops an event whose visit it has not seen yet.
    sending = post({ v: id, visit: arrival }).then(() => {
      sending = null;
    });
    arrival = null;
  }
  const events = waiting;
  waiting = [];
  if (events.length === 0) return;
  const send = () => events.forEach((e) => void post({ v: id, ...e }));
  if (sending) void sending.then(send);
  else send();
}

/** Starts the visit on the first page of a document. */
export function startVisit(): void {
  if (started) return;
  started = true;
  const page = pageKind(location.pathname);
  if (!page || readConsent() === "denied") return;

  const query = new URLSearchParams(location.search);
  const host = document.referrer ? referrerHost(document.referrer) : null;
  const own = referrerHost(location.origin);
  const external = host !== null && host !== own && !RETURNING.test(host);
  const tagged = query.has("utm_source") || query.has("utm_campaign");
  const nav = performance.getEntriesByType?.("navigation")[0] as
    PerformanceNavigationTiming | undefined;
  const again = nav?.type === "reload" || nav?.type === "back_forward";

  const previous = stored();
  if (previous && (again || !(external || tagged))) {
    visitId = previous;
    visitEvent("page");
    return;
  }
  // A reload, or a step inside the site that loads the page anew, is no
  // arrival either; without a kept id it is simply not counted.
  if (again || (host !== null && !external && !tagged)) return;

  visitId = crypto.randomUUID();
  arrival = {
    host: external ? host : null,
    source: cleanTag(query.get("utm_source")),
    medium: cleanTag(query.get("utm_medium")),
    campaign: cleanTag(query.get("utm_campaign"), 80),
    page: page.kind,
    job: page.jobId,
    locale: document.documentElement.lang,
  };
  flushVisit();
}

export function visitEvent(kind: EventKind, job?: unknown): void {
  if (!visitId) return;
  if (waiting.length < MAX_WAITING)
    waiting.push({ k: kind, ...(isUuid(job) ? { j: job } : {}) });
  flushVisit();
}

/** Called on every page of the visit after the first. */
export function visitPage(pathname: string, first: boolean): void {
  const page = pageKind(pathname);
  if (!page) return;
  if (!first) visitEvent("page");
  if (page.jobId) visitEvent("job_open", page.jobId);
}

/** A tap on a vacancy's phone or Telegram link, wherever it stands. */
export function contactOf(
  target: EventTarget | null,
  pathname: string,
): { kind: EventKind; jobId: string } | null {
  const href =
    target instanceof Element
      ? target.closest("a[href]")?.getAttribute("href")
      : null;
  const jobId = pageKind(pathname)?.jobId;
  if (!href || !jobId) return null;
  if (href.startsWith("tel:")) return { kind: "phone_click", jobId };
  return /^https:\/\/t\.me\//.test(href)
    ? { kind: "telegram_click", jobId }
    : null;
}

const FROM_TRACK: Record<string, EventKind> = {
  job_apply_submit: "application",
  bookmark_added: "bookmark",
  search_performed: "search",
  saved_search_created: "saved_search",
  signup_complete: "signup",
  vacancy_post_start: "vacancy_start",
  vacancy_post_complete: "vacancy_posted",
};

/** The product's own events, as the visit records them. */
export function visitFromTrack(
  name: string,
  props: Record<string, unknown>,
): void {
  const kind = FROM_TRACK[name];
  if (kind) visitEvent(kind, props.job_id);
}

/** Tests only. */
export function resetVisit(): void {
  started = false;
  visitId = null;
  arrival = null;
  waiting = [];
  sending = null;
}

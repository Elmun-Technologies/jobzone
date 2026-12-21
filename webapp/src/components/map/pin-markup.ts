// One source of truth for the job pins on every web map (landing showcase
// + /explore, Yandex and Leaflet engines alike).
//
// A salary is a volt price bubble ("6 mln") with a short tail whose tip sits
// on the point; a vacancy with no stated salary is a small ink dot in a volt
// ring, so "Kelishiladi" labels never flood the map. Hover or selection turns
// a bubble ink with volt figures. Nearby pins fold into an ink cluster with a
// volt count (`clusterMarkup`). All styling lives in globals.css (`.ypin*`,
// `.ycluster*`), so the two engines draw the same pin and a selected state is
// one class toggle on the DOM node.
//
// Everything is `display:inline-block` + `white-space:nowrap` on purpose: both
// engines drop the markup into a zero-width positioned wrapper, where a block
// element collapses to width 0. `data-job-id` makes every pin addressable
// from plain DOM event delegation (hover card, click, list ↔ pin highlight).

export type PinTier = "brand" | "premium" | null;

/** Escape raw employer text before it lands in pin/card HTML strings. */
export function escHtml(v: string): string {
  return v
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The pin's modifier classes for a listing tier. */
export function pinClass(tier: PinTier): string {
  if (tier === "premium") return "ypin--premium";
  if (tier === "brand") return "ypin--brand";
  return "";
}

/**
 * The pill markup. Values are interpolated verbatim: Leaflet callers pass
 * escaped text (escHtml); Yandex callers pass `$[properties.…]` tokens and
 * let the template engine substitute (it HTML-escapes property values).
 */
export function salaryPinMarkup(v: {
  pill: string;
  jobId: string;
  cls: string;
  /** Other vacancies at the very same address, folded into this pin. */
  also?: string[];
}): string {
  const also = v.also?.length
    ? ` data-also="${escHtml(v.also.join(" "))}"`
    : "";
  const more = v.also?.length
    ? `<span class="ypin__more">+${v.also.length}</span>`
    : "";
  return `<div data-job-id="${escHtml(v.jobId)}"${also} class="ypin ${v.cls}"><span class="ypin__b"><i class="ypin__dot"></i>${v.pill}${more}</span></div>`;
}

/** The pin of a vacancy without a stated salary: an ink dot, volt ring. */
export function dotPinMarkup(v: {
  jobId: string;
  cls: string;
  also?: string[];
}): string {
  const also = v.also?.length
    ? ` data-also="${escHtml(v.also.join(" "))}"`
    : "";
  return `<span data-job-id="${escHtml(v.jobId)}"${also} class="ypin-dot ${v.cls}"></span>`;
}

/** Allow room for the unit in labels such as “180 000/день”. */
export const RATE_HALF_WIDTH = 58;

/**
 * Clickable hit-box for the Yandex `iconShape` option, matching the bubble,
 * which stands above the point on its tail (without it the clusterer draws
 * stray badges and taps miss).
 */
export const SALARY_PIN_SHAPE = {
  type: "Rectangle" as const,
  coordinates: [
    [-RATE_HALF_WIDTH, -34],
    [RATE_HALF_WIDTH, 0],
  ],
};

/** Hit-box of the no-salary dot, centred on the point. */
export const DOT_PIN_SHAPE = {
  type: "Circle" as const,
  coordinates: [0, 0],
  radius: 10,
};

export type ClusterSize = "s" | "m" | "l" | "xl";

/** The cluster bubble's size step for [count] vacancies. */
export function clusterSize(count: number): ClusterSize {
  if (count < 10) return "s";
  if (count < 100) return "m";
  if (count < 1000) return "l";
  return "xl";
}

/** Radius in px of a cluster bubble of [size] (globals.css `.ycluster--*`). */
export function clusterRadius(size: ClusterSize): number {
  return { s: 17, m: 21, l: 25, xl: 29 }[size];
}

/**
 * The cluster bubble: an ink circle with the volt count. [count] is a
 * number (Leaflet) or a Yandex template token; [size] likewise.
 */
export function clusterMarkup(v: {
  count: number | string;
  size: ClusterSize | string;
}): string {
  return `<div class="ycluster ycluster--${v.size}">${v.count}</div>`;
}

/**
 * Marks the pins of [jobId] as active (ink) inside [root], clearing the
 * previous one — the list ↔ map highlight, engine-agnostic.
 */
export function setActivePin(root: ParentNode | null, jobId: string | null) {
  if (!root) return;
  for (const el of root.querySelectorAll(
    ".ypin.is-active, .ypin-dot.is-active",
  ))
    el.classList.remove("is-active");
  if (!jobId) return;
  const id = CSS.escape(jobId);
  for (const el of root.querySelectorAll(
    `[data-job-id="${id}"], [data-also~="${id}"]`,
  ))
    el.classList.add("is-active");
}

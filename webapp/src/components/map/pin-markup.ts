// One source of truth for the salary pin on every web map (landing showcase
// + /explore, Yandex and Leaflet engines alike).
//
// The look is deliberately quiet: a white pill with the salary in the site's
// own type, a hairline border and a soft shadow — the map is the picture, the
// pins are labels on it. Hover or selection turns a pin ink; a paid
// (premium) listing is ink from the start with a small volt dot. All styling
// lives in globals.css (`.ypin*`), so the two engines draw the same pin and a
// selected state is one class toggle on the DOM node.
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

/** The zoomed-out pin: a small ink dot, so a city view is not a wall of tags. */
export function dotPinMarkup(v: { jobId: string; cls: string }): string {
  return `<span data-job-id="${escHtml(v.jobId)}" class="ypin-dot ${v.cls}"></span>`;
}

/**
 * Clickable hit-box for the Yandex `iconShape` option, matching the pill,
 * which is centred on the point (without it the clusterer draws stray badges
 * and taps miss). ~100px covers "12,5 mln" comfortably.
 */
export const SALARY_PIN_SHAPE = {
  type: "Rectangle" as const,
  coordinates: [
    [-50, -15],
    [50, 15],
  ],
};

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

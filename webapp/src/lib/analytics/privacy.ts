import { analyticsAllowed } from "@/lib/consent";

/** Deliberately small public route list. Never forward a dynamic segment,
 * query, fragment, page title, or a new route by default. */
export function publicPage(pathname: string): string | null {
  const path =
    pathname.replace(/^\/(uz|ru|en)(?=\/|$)/, "").replace(/\/$/, "") || "/";
  if (/^\/(jobs|explore|companies|tariflar|pricing|terms|privacy)?$/.test(path))
    return path;
  const detail = /^\/(jobs|companies)\/[a-f0-9-]{36}$/i.exec(path);
  return detail ? "/" + detail[1].toLowerCase() + "/detail" : null;
}

export function currentPage() {
  return analyticsAllowed() ? publicPage(window.location.pathname) : null;
}

/** SDK callbacks can outlive React components. Validate both the queued
 * URL and the current screen at send time, discard non-pageview events. */
export function publicMetric<T extends "pageview" | "event" | "vital">(event: {
  type: T;
  url: string;
}) {
  const route = currentPage();
  if (!route || event.type === "event") return null;
  try {
    const url = new URL(event.url, location.origin);
    if (
      url.origin !== location.origin ||
      (url.pathname !== route && publicPage(url.pathname) !== route)
    )
      return null;
    return { type: event.type, url: location.origin + route, route };
  } catch {
    return null;
  }
}

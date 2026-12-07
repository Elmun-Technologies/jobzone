import { notFound } from "next/navigation";

/**
 * Any path under a locale that no route matches. Without it Next answers with
 * its bare built-in 404 (English, no header, no `lang`); routing it to
 * `notFound()` renders this locale's own not-found page inside the layout.
 * A catch-all has the lowest priority, so it never shadows a real route.
 */
export default function UnmatchedPath() {
  notFound();
}

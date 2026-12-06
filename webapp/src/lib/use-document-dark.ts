"use client";

import { useSyncExternalStore } from "react";

/**
 * True while the page is in the dark theme (the `dark` class on <html>,
 * set before paint by the layout's theme script and flipped by the header
 * toggle). Maps use it to pick night tiles that sit in the charcoal canvas.
 */
export function useDocumentDark(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mo = new MutationObserver(onChange);
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
      return () => mo.disconnect();
    },
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}

"use client";

import { Check, ChevronDown, MapPin } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

export type RegionOption = { value: string; label: string };

/** How long typed letters keep adding to one type-ahead search. */
const TYPEAHEAD_MS = 600;
/** The panel's tallest size; it shrinks to the room left on the screen. */
const PANEL_MAX = 320;
const GAP = 8;

type Place = {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
};

/**
 * The home hero's region picker: a select-only combobox (WAI-ARIA APG
 * pattern) drawn with the brand's tokens instead of a native `<select>`,
 * whose OS popup opened as a bright blue list over the dark hero.
 *
 * Focus stays on the trigger the whole time — the highlighted row is
 * announced through aria-activedescendant — so Tab and the form behave as
 * with any field. The panel is portalled to <body>: the hero clips its
 * rounded corners with overflow-hidden, which would cut a dropdown off.
 * The value is submitted through a hidden `region` input.
 */
export function RegionPicker({
  options,
  name = "region",
  label,
  defaultValue = "",
  className,
}: {
  /** First entry is the "all regions" choice (value ""). */
  options: RegionOption[];
  name?: string;
  /** The field's accessible name ("Region"). */
  label: string;
  defaultValue?: string;
  className?: string;
}) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (i: number) => `${baseId}-opt-${i}`;

  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);

  const triggerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const selected = options[selectedIndex];

  const openAt = useCallback((index: number) => {
    setActive(index);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setPlace(null);
  }, []);

  const choose = useCallback(
    (index: number) => {
      const option = options[index];
      if (option) setValue(option.value);
      close();
      triggerRef.current?.focus();
    },
    [options, close],
  );

  // Place the panel under the trigger, or above it when the room below is
  // short and there is more above; never wider than the screen.
  const measure = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, 240), vw - GAP * 2);
    const left = Math.min(Math.max(GAP, r.left), vw - width - GAP);
    const below = vh - r.bottom - GAP * 2;
    const above = r.top - GAP * 2;
    if (below >= Math.min(PANEL_MAX, 200) || below >= above) {
      setPlace({
        left,
        width,
        top: r.bottom + GAP,
        maxHeight: Math.max(120, Math.min(PANEL_MAX, below)),
      });
    } else {
      setPlace({
        left,
        width,
        bottom: vh - r.top + GAP,
        maxHeight: Math.max(120, Math.min(PANEL_MAX, above)),
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  // A press anywhere outside the trigger and the panel closes it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || listRef.current?.contains(t)) {
        return;
      }
      close();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, close]);

  // Keep the highlighted row in view while arrowing through a scrolled list.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${baseId}-opt-${active}`)?.scrollIntoView?.({
      block: "nearest",
    });
  }, [open, active, place, baseId]);

  const typeAhead = (char: string) => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > TYPEAHEAD_MS ? char : t.text + char;
    t.at = now;
    const query = t.text.toLocaleLowerCase();
    const from = open ? active : selectedIndex;
    // A repeated single letter cycles through the rows that start with it.
    const cycling = query.length > 1 && [...query].every((c) => c === query[0]);
    const needle = cycling ? query[0] : query;
    const start = cycling || query.length === 1 ? from + 1 : from;
    for (let k = 0; k < options.length; k++) {
      const i = (start + k) % options.length;
      if (options[i].label.toLocaleLowerCase().startsWith(needle)) {
        if (open) setActive(i);
        else openAt(i);
        return;
      }
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1;
    if (!open) {
      switch (e.key) {
        case "Enter":
        case " ":
        case "ArrowDown":
        case "ArrowUp":
          e.preventDefault();
          openAt(selectedIndex);
          return;
        case "Home":
          e.preventDefault();
          openAt(0);
          return;
        case "End":
          e.preventDefault();
          openAt(last);
          return;
      }
    } else {
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          if (e.altKey) return;
          setActive((i) => Math.min(last, i + 1));
          return;
        case "ArrowUp":
          e.preventDefault();
          if (e.altKey) {
            choose(active);
            return;
          }
          setActive((i) => Math.max(0, i - 1));
          return;
        case "Home":
          e.preventDefault();
          setActive(0);
          return;
        case "End":
          e.preventDefault();
          setActive(last);
          return;
        case "PageDown":
          e.preventDefault();
          setActive((i) => Math.min(last, i + 10));
          return;
        case "PageUp":
          e.preventDefault();
          setActive((i) => Math.max(0, i - 10));
          return;
        case "Enter":
        case " ":
          e.preventDefault();
          choose(active);
          return;
        case "Escape":
          e.preventDefault();
          close();
          return;
        case "Tab":
          // APG: leaving the field keeps the highlighted choice.
          choose(active);
          return;
      }
    }
    if (
      e.key.length === 1 &&
      e.key !== " " &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      typeAhead(e.key);
    }
  };

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <div
        ref={triggerRef}
        role="combobox"
        tabIndex={0}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => (open ? close() : openAt(selectedIndex))}
        onKeyDown={onKeyDown}
        className={cn(
          "bg-muted text-foreground focus-visible:ring-ring flex h-12 min-w-0 cursor-pointer items-center gap-1.5 rounded-full pr-3 pl-4 text-sm outline-none select-none focus-visible:ring-2",
          className,
        )}
      >
        <MapPin aria-hidden className="text-muted-foreground size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{selected?.label}</span>
        <ChevronDown
          aria-hidden
          className={cn(
            "text-muted-foreground size-4 shrink-0 transition-transform motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </div>
      {open
        ? createPortal(
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={label}
              tabIndex={-1}
              // Rows take the press without stealing focus from the trigger.
              onPointerDown={(e) => e.preventDefault()}
              style={
                place
                  ? {
                      left: place.left,
                      width: place.width,
                      top: place.top,
                      bottom: place.bottom,
                      maxHeight: place.maxHeight,
                    }
                  : { visibility: "hidden" }
              }
              className="dark text-foreground fixed z-[60] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#0a0a0a] p-1.5 text-sm shadow-[0_18px_48px_rgb(0_0_0/0.55)]"
            >
              {options.map((o, i) => {
                const isSelected = i === selectedIndex;
                return (
                  <li
                    key={o.value || "all"}
                    id={optionId(i)}
                    role="option"
                    aria-selected={isSelected}
                    onPointerMove={() => i !== active && setActive(i)}
                    onClick={() => choose(i)}
                    className={cn(
                      "flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2",
                      i === active && "bg-white/[0.08]",
                      isSelected && "font-semibold",
                    )}
                  >
                    <span
                      aria-hidden
                      className="flex size-4 shrink-0 items-center justify-center"
                    >
                      {isSelected ? (
                        <Check
                          className="text-primary-ink size-4"
                          strokeWidth={3}
                        />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  </li>
                );
              })}
            </ul>,
            document.body,
          )
        : null}
    </>
  );
}

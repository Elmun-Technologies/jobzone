"use client";

import { BriefcaseBusiness, Clock3, Layers, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";

import { useSession } from "@/components/auth/session-provider";
import type { CategoryWithCount } from "@/lib/data/categories";
import {
  forgetKeywords,
  recentKeywords,
  searchChoices,
  type SearchChoice,
} from "@/lib/job-search";
import { cn } from "@/lib/utils";

// While the session is unresolved never read or write the guest history.
export function useSearchHistoryOwner() {
  const { userId, signedIn } = useSession();
  return userId ?? (signedIn === false ? "guest" : null);
}

const NO_HISTORY: string[] = [];
const icons = {
  recent: Clock3,
  category: Layers,
  title: BriefcaseBusiness,
  profession: Search,
};

/** Keep the menu outside clipped cards, above a phone keyboard when needed. */
function menuPosition(field: HTMLInputElement): CSSProperties {
  const box = (field.form ?? field).getBoundingClientRect();
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const left = viewport?.offsetLeft ?? 0;
  const height = viewport?.height ?? window.innerHeight;
  const vw = viewport?.width ?? window.innerWidth;
  const width = Math.min(vw - 16, box.width);
  const above = box.top - top - 16;
  const below = top + height - box.bottom - 16;
  const flip = below < 200 && above > below;
  return {
    width,
    left: Math.max(left + 8, Math.min(box.left, left + vw - width - 8)),
    maxHeight: Math.min(380, Math.max(96, flip ? above : below)),
    top: flip ? box.top - 8 : box.bottom + 8,
    transform: flip ? "translateY(-100%)" : undefined,
  };
}

/** Local suggestions only. DOM focus stays on the input as users move
 * through the list. Recent searches are read only on explicit interaction. */
export function AnimatedSearchInput({
  name,
  defaultValue = "",
  examples,
  ariaLabel,
  className,
  categories = [],
  titles = [],
  onPick,
  onClear,
}: {
  name: string;
  defaultValue?: string;
  examples: string[];
  ariaLabel: string;
  className?: string;
  categories?: CategoryWithCount[];
  titles?: string[];
  onPick: (choice: SearchChoice) => void;
  onClear?: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations("jobSearch");
  const jobs = useTranslations("jobs");
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const owner = useSearchHistoryOwner();
  const [history, setHistory] = useState<{
    owner: string | null;
    words: string[];
  } | null>(null);
  const recent =
    history && history.owner === owner ? history.words : NO_HISTORY;
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const [example, setExample] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const menuId = useId();
  const choices = useMemo(
    () =>
      open
        ? searchChoices(value, locale, recent, categories, titles, examples)
        : [],
    [open, value, locale, recent, categories, titles, examples],
  );
  const visible = open && choices.length > 0;
  const selected = choices[active];
  const activeId = selected ? `${menuId}-${active}` : undefined;
  const rotate = !open && !value && examples.length > 0;

  useEffect(() => {
    if (
      !rotate ||
      examples.length < 2 ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const id = window.setInterval(
      () => setExample((i) => (i + 1) % examples.length),
      2600,
    );
    return () => window.clearInterval(id);
  }, [rotate, examples.length]);

  useEffect(() => {
    if (!visible) return;
    function measure() {
      if (input.current) setPosition(menuPosition(input.current));
    }
    measure();
    const viewport = window.visualViewport;
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
    };
  }, [visible]);

  useEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  function close() {
    setOpen(false);
    setActive(-1);
  }
  function show() {
    if (!open || history?.owner !== owner)
      setHistory({ owner, words: recentKeywords(owner) });
    setOpen(true);
  }
  function choose(choice: SearchChoice) {
    setValue(choice.kind === "category" ? "" : choice.value);
    close();
    input.current?.blur();
    onPick(choice);
  }
  function remove(word?: string) {
    setHistory({ owner, words: forgetKeywords(word, owner) });
    setActive(-1);
  }

  return (
    <div className="relative flex min-w-0 flex-1 items-center">
      <input
        ref={input}
        role="combobox"
        type="text"
        name={name}
        value={value}
        enterKeyHint="search"
        maxLength={120}
        autoComplete="off"
        aria-label={ariaLabel}
        aria-expanded={visible}
        aria-controls={visible ? menuId : undefined}
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        aria-describedby={`${menuId}-help`}
        placeholder={rotate ? "" : ariaLabel}
        onFocus={show}
        onClick={show}
        onBlur={close}
        onChange={(event) => {
          setValue(event.target.value);
          setActive(-1);
          show();
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) show();
            const count = open
              ? choices.length
              : searchChoices(
                  value,
                  locale,
                  recentKeywords(owner),
                  categories,
                  titles,
                  examples,
                ).length;
            if (count)
              setActive(
                event.key === "ArrowDown"
                  ? (active + 1) % count
                  : active <= 0
                    ? count - 1
                    : active - 1,
              );
          } else if (event.key === "Enter") {
            if (selected) {
              event.preventDefault();
              choose(selected);
            } else close();
          } else if (
            event.key === "Delete" &&
            visible &&
            (event.shiftKey
              ? choices.some((c) => c.kind === "recent")
              : selected?.kind === "recent")
          ) {
            event.preventDefault();
            remove(event.shiftKey ? undefined : selected?.value);
          }
        }}
        className={cn(className, "min-w-0")}
      />
      <span id={`${menuId}-help`} className="sr-only">
        {t("keyboard")}
      </span>
      {value && (
        <button
          type="button"
          aria-label={jobs("clear")}
          className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-9 shrink-0 items-center justify-center rounded-full"
          onClick={() => {
            setValue("");
            setActive(-1);
            onClear?.();
            input.current?.focus();
          }}
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
      {rotate && (
        <span
          key={example}
          style={{ animationFillMode: "backwards" }}
          aria-hidden
          className="text-muted-foreground animate-placeholder-cycle pointer-events-none absolute inset-0 flex items-center truncate px-1 motion-reduce:animate-none"
        >
          {examples[example]}
        </span>
      )}
      {visible &&
        position &&
        createPortal(
          <div
            style={position}
            className="border-border bg-card text-foreground fixed z-[100] overflow-y-auto overscroll-contain rounded-2xl border p-1.5 shadow-xl"
            onMouseDown={(event) => event.preventDefault()}
          >
            {choices.some((c) => c.kind === "recent") && (
              <div className="flex items-center justify-between gap-2 px-3 text-xs">
                <span className="text-muted-foreground">{t("onDevice")}</span>
                <button
                  type="button"
                  tabIndex={-1}
                  className="min-h-10 font-semibold hover:underline"
                  onClick={() => remove()}
                >
                  {t("clearAll")}
                </button>
              </div>
            )}
            <ul id={menuId} role="listbox" aria-label={t("suggestions")}>
              {choices.map((choice, i) => {
                const Icon = icons[choice.kind];
                return (
                  <li
                    key={choice.kind + choice.value}
                    role="presentation"
                    className={cn(
                      "hover:bg-muted flex items-center rounded-xl",
                      active === i && "bg-muted",
                    )}
                  >
                    <button
                      type="button"
                      role="option"
                      tabIndex={-1}
                      id={`${menuId}-${i}`}
                      aria-selected={i === active}
                      aria-label={`${choice.label} ${t(choice.kind)}`}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm"
                      onClick={() => choose(choice)}
                    >
                      <Icon
                        aria-hidden
                        className="text-muted-foreground size-4 shrink-0"
                      />
                      <span className="flex-1 truncate font-medium">
                        {choice.label}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {t(choice.kind)}
                      </span>
                    </button>
                    {choice.kind === "recent" && (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={t("remove", { value: choice.label })}
                        className="text-muted-foreground hover:text-foreground grid size-11 shrink-0 place-items-center rounded-full"
                        onClick={() => remove(choice.value)}
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}

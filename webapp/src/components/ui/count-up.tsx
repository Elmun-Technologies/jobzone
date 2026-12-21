"use client";

import { useEffect, useRef, useState } from "react";

import { groupNumber } from "@/lib/format";

type CountUpProps = {
  value: number;
  durationMs?: number;
  className?: string;
};

/**
 * A live figure that counts up from zero the first time it scrolls into
 * view. The server renders the final value (so crawlers, no-JS visitors and
 * reduced-motion users see the real number at once); the browser only
 * animates when motion is allowed.
 */
export function CountUp(props: CountUpProps) {
  // A new total must replace any previous frame, even if motion is off.
  return (
    <AnimatedTotal key={`${props.value}:${props.durationMs}`} {...props} />
  );
}

function AnimatedTotal({ value, durationMs = 1100, className }: CountUpProps) {
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || durationMs <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        // The frame timestamp can predate performance.now() in this callback.
        let start: number | undefined;
        const tick = (now: number) => {
          start ??= now;
          const p = Math.min(1, (now - start) / durationMs);
          const eased = 1 - Math.pow(1 - p, 3);
          setShown(Math.round(value * eased));
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, durationMs]);

  return (
    <span
      ref={ref}
      className={className}
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {groupNumber(shown)}
    </span>
  );
}

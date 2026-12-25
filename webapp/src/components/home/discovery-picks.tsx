"use client";

import { ArrowUpRight, Shuffle, Sparkles } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { track } from "@/lib/analytics/track";
import { keepFiguresTogether, locationText, salaryText } from "@/lib/format";
import { employerInitial, isUnnamedEmployer } from "@/lib/pay-estimate";
import { cn } from "@/lib/utils";
import { useDiscovery } from "./discovery";

const photos = [
  ["hero/crew-dusk", "object-[70%_30%]"],
  ["hero/courier-ride", "object-[30%_20%] -scale-x-100"],
  ["jobs/warehouse2", "object-center"],
  ["hero/courier-door", "object-[57%_20%]"],
];

export function DiscoveryScene() {
  // Hydration must reuse the preloaded image. Load an alternate only
  // when the visitor explicitly asks to see another group of jobs.
  const { scene } = useDiscovery();
  const index = scene % photos.length;
  const [loaded, setLoaded] = useState(0);
  return (
    <>
      <Image
        src="/images/hero/crew-dusk.webp"
        alt=""
        fill
        preload
        sizes="(max-width: 640px) 100vw, (max-width: 1023px) 1024px, (max-width: 1536px) 100vw, 1536px"
        className="-z-20 object-cover object-[70%_30%]"
      />
      {index > 0 && (
        <Image
          key={index}
          alt=""
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1023px) 1024px, (max-width: 1536px) 100vw, 1536px"
          src={`/images/${photos[index][0]}.webp`}
          onLoad={() => setLoaded(index)}
          className={cn(
            "-z-20 object-cover motion-safe:transition-opacity motion-safe:duration-700",
            photos[index][1],
            loaded === index ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </>
  );
}

export function OtherJobs({ surface }: { surface: "hero" | "grid" }) {
  const t = useTranslations("home.discovery");
  const { refresh, canRefresh } = useDiscovery();
  if (!canRefresh) return null;
  return (
    <button
      type="button"
      onClick={() => refresh(surface)}
      aria-controls={`discovery-${surface}`}
      className={cn(
        "group inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-sm font-bold motion-safe:transition-transform motion-safe:active:scale-95",
        surface === "hero"
          ? "bg-primary text-primary-foreground shadow-lg hover:brightness-105"
          : "bg-card text-foreground hover:bg-primary hover:text-primary-foreground ring-border ring-1",
      )}
    >
      <Shuffle
        aria-hidden
        className="size-4 motion-safe:transition-transform motion-safe:group-hover:-rotate-12"
      />
      {t("more")}
    </button>
  );
}

// One impression per visible group per draw. An action button nested inside
// a card isn't a job open. Send the position, never the search or address.
export function useDiscoveryEvents<T extends HTMLElement>(
  surface: "hero" | "grid",
) {
  const { seed, hero, grid } = useDiscovery();
  const count = (surface === "hero" ? hero : grid).length;
  const ref = useRef<T>(null);
  const sent = useRef<number | null>(null);
  useEffect(() => {
    if (
      !ref.current ||
      !count ||
      !seed ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || sent.current === seed)
          return;
        sent.current = seed;
        track("discovery_impression", { surface, count });
        observer.disconnect();
      },
      { threshold: 0.1 },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [count, seed, surface]);
  return ref;
}

export function HeroPicks() {
  const { hero, seed, loadingArea } = useDiscovery();
  const ref = useDiscoveryEvents<HTMLDivElement>("hero");
  const t = useTranslations("home.discovery");
  const tj = useTranslations("jobs");
  const locale = useLocale();
  if (loadingArea)
    return (
      <div
        aria-busy="true"
        className="grid gap-2 lg:col-start-2 lg:row-span-2 lg:mb-1"
      >
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-20 rounded-2xl bg-black/30 backdrop-blur motion-safe:animate-pulse"
          />
        ))}
      </div>
    );
  if (!hero.length) return null;
  return (
    <div
      className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:mb-1"
      ref={ref}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-foreground inline-flex items-center gap-2 rounded-full bg-black/55 px-3 py-2 text-xs font-semibold tracking-wide uppercase backdrop-blur">
          <Sparkles aria-hidden className="text-primary-ink size-4" />
          {t("picks")}
        </span>
        <OtherJobs surface="hero" />
      </div>
      <div aria-live="polite" id="discovery-hero" className="grid gap-2">
        {hero.map((job, i) => {
          const perKey = `per.${job.salaryPeriod}`;
          const salary = salaryText(
            job,
            tj.has(perKey) ? tj(perKey) : null,
            locale,
          );
          return (
            <div
              key={job.id}
              className={seed ? "rise-in min-w-0" : "min-w-0"}
              style={{ animationDelay: `${45 * i}ms` }}
            >
              <Link
                href={`/jobs/${job.id}`}
                prefetch={false}
                onClick={() =>
                  track("discovery_open", { surface: "hero", position: i + 1 })
                }
                className="group bg-card/85 hover:bg-card flex min-w-0 items-center gap-3 rounded-2xl border border-white/10 p-3 backdrop-blur-xl transition-colors"
              >
                <span className="bg-muted text-foreground flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold">
                  {employerInitial(job)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="text-foreground block truncate text-[15px] font-semibold">
                    {job.title}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {[
                      isUnnamedEmployer(job)
                        ? tj("employerUnnamed")
                        : job.companyName,
                      locationText(job),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="text-primary-ink mt-1 block text-sm font-bold">
                    {salary ? keepFiguresTogether(salary) : tj("negotiable")}
                  </span>
                </span>
                <span className="bg-muted group-hover:bg-primary group-hover:text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-full transition-colors">
                  <ArrowUpRight
                    aria-hidden
                    className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
                  />
                </span>
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}

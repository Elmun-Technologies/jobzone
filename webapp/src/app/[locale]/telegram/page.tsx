import type { Metadata } from "next";
import Image from "next/image";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Briefcase,
  MapPinned,
  Megaphone,
  Send,
  ShieldCheck,
} from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Panel, SectionHeading } from "@/components/home/section-heading";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { categoryNameLabel } from "@/lib/category-label";
import { appLinks } from "@/lib/app-links";
import {
  getPublicTelegramChannels,
  type PublicTelegramChannel,
} from "@/lib/data/telegram-channels";
import { localeAlternates, socialMetadata } from "@/lib/seo";
import { cn } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "telegramPage" });
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates(locale, "telegram"),
    ...socialMetadata(locale, "telegram", t("metaTitle"), t("metaDescription")),
  };
}

// The channel list is the live 0058/0101 map, read through a cached public
// client (one hour, flushed by the "telegram-channels" tag), so the page is
// prerendered and refreshed on that window. Nothing here is per visitor.
export const revalidate = 3600;

/**
 * The Telegram network page: where a vacancy goes once it is open, and which
 * channels a seeker can join. Every channel shown is a real active row — no
 * channel, no card — and the bot / main-channel buttons come from the same
 * env links as the rest of the site (lib/app-links), so nothing here can point
 * at a handle that is not live.
 */
export default async function TelegramChannelsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("telegramPage");

  const channels = await getPublicTelegramChannels();
  const links = appLinks();
  const main = channels.find((c) => c.kind === "main" && c.url) ?? null;
  const mainUrl = main?.url ?? links.telegramChannel;
  const trades = channels.filter(
    (c) => c.kind === "trade" || c.kind === "pair",
  );
  const regions = channels.filter((c) => c.kind === "region");
  const daily = channels.filter((c) => c.kind === "daily");

  let n = 0;
  const next = () => `${String(++n).padStart(2, "0")}.`;
  const waysIndex = next();
  const dailyIndex = daily.length > 0 ? next() : "";
  const tradesIndex = trades.length > 0 ? next() : "";
  const regionsIndex = regions.length > 0 ? next() : "";
  const flowIndex = next();
  const safetyIndex = next();

  // A way whose link is not configured (no bot, no channel yet) is left out
  // rather than described without a way to reach it.
  const ways = [
    {
      key: "site" as const,
      Icon: Briefcase,
      image: "/images/people/warehouse.webp",
      href: "/jobs",
      external: false,
    },
    {
      key: "channels" as const,
      Icon: Megaphone,
      image: "/images/people/seamstress.webp",
      href: channels.length > 0 ? "#kanallar" : mainUrl,
      external: channels.length === 0,
    },
    {
      key: "bot" as const,
      Icon: Bot,
      image: "/images/people/courier.webp",
      href: links.telegramBot,
      external: true,
    },
    {
      key: "map" as const,
      Icon: MapPinned,
      image: "/images/people/walker.webp",
      href: "/explore",
      external: false,
    },
  ].filter((w) => w.href !== null);

  return (
    <>
      {/* Hero — ink panel, the phone-in-hand photo on a volt block. */}
      <section className="px-2 pt-2 sm:px-4 sm:pt-3">
        <div className="bg-ink text-ink-foreground mx-auto grid w-full max-w-7xl gap-8 overflow-hidden rounded-[2rem] p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:p-14">
          <div className="flex flex-col justify-between gap-10">
            <p className="text-ink-foreground/70 text-sm font-medium">
              <span className="text-ink-accent">00.</span> {t("eyebrow")}
            </p>
            <div>
              <h1 className="text-[clamp(2.75rem,6.4vw,5.75rem)] leading-[0.95] font-medium tracking-[-0.05em] text-balance">
                {t("title")}
              </h1>
              <p className="text-ink-foreground/70 mt-6 max-w-xl text-lg text-pretty">
                {t("lead")}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {mainUrl ? (
                <a
                  href={mainUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ variant: "primary", size: "lg" }),
                    "gap-2",
                  )}
                >
                  <Send className="size-4" />
                  {t("joinMain")}
                </a>
              ) : null}
              {links.telegramBot ? (
                <a
                  href={links.telegramBot}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ink-foreground inline-flex h-12 items-center gap-2 rounded-full border border-white/25 px-6 font-semibold transition-colors hover:bg-white/10"
                >
                  <Bot className="size-4" />
                  {t("openBot")}
                </a>
              ) : null}
              {!mainUrl && !links.telegramBot ? (
                <Link
                  href="/jobs"
                  className={cn(
                    buttonVariants({ variant: "primary", size: "lg" }),
                    "gap-2",
                  )}
                >
                  {t("ways.site.cta")}
                  <ArrowRight className="size-4" />
                </Link>
              ) : null}
              {channels.length > 0 ? (
                <a
                  href="#kanallar"
                  className="text-ink-foreground inline-flex h-12 items-center gap-2 rounded-full border border-white/25 px-6 font-semibold transition-colors hover:bg-white/10"
                >
                  {t("seeChannels")}
                  <ArrowRight className="size-4" />
                </a>
              ) : null}
            </div>
          </div>
          <div className="bg-primary relative min-h-80 overflow-hidden rounded-[1.5rem] sm:min-h-[28rem]">
            <Image
              src="/images/people/phone.webp"
              alt=""
              fill
              priority
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="object-contain object-bottom"
            />
          </div>
        </div>
      </section>

      {/* Four ways — one account. */}
      <Panel>
        <SectionHeading
          index={waysIndex}
          eyebrow={t("waysEyebrow")}
          title={t("waysTitle")}
        />
        <ul
          className={cn(
            "mt-10 grid gap-2 sm:grid-cols-2 sm:gap-3",
            ways.length === 4
              ? "lg:grid-cols-4"
              : ways.length === 3
                ? "lg:grid-cols-3"
                : "lg:grid-cols-2",
          )}
        >
          {ways.map(({ key, Icon, image, href, external }) => {
            const body = (
              <>
                <div className="bg-card relative h-44 overflow-hidden rounded-2xl">
                  <Image
                    src={image}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 20vw, (min-width: 640px) 45vw, 90vw"
                    className="object-contain object-bottom"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Icon className="size-4" />
                  <h3 className="text-foreground text-lg font-semibold tracking-tight">
                    {t(`ways.${key}.title`)}
                  </h3>
                </div>
                <p className="text-muted-foreground text-sm text-pretty">
                  {t(`ways.${key}.body`)}
                </p>
                {href ? (
                  <span className="text-foreground mt-auto inline-flex items-center gap-1 text-sm font-semibold">
                    {t(`ways.${key}.cta`)}
                    {external ? (
                      <ArrowUpRight className="size-4" />
                    ) : (
                      <ArrowRight className="size-4" />
                    )}
                  </span>
                ) : null}
              </>
            );
            const cls =
              "bg-muted flex h-full flex-col gap-3 rounded-3xl p-3 pb-5 [&>*:not(:first-child)]:px-2";
            return (
              <li key={key}>
                {!href ? (
                  <div className={cls}>{body}</div>
                ) : external ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(cls, "hover:bg-muted/70 transition-colors")}
                  >
                    {body}
                  </a>
                ) : href.startsWith("#") ? (
                  <a
                    href={href}
                    className={cn(cls, "hover:bg-muted/70 transition-colors")}
                  >
                    {body}
                  </a>
                ) : (
                  <Link
                    href={href}
                    className={cn(cls, "hover:bg-muted/70 transition-colors")}
                  >
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>

      {daily.length > 0 ? (
        <Panel id="kanallar">
          <SectionHeading
            index={dailyIndex}
            eyebrow={t("dailyEyebrow")}
            title={t("dailyTitle")}
            lead={t("dailyLead")}
          />
          <ChannelGrid
            channels={daily}
            join={t("join")}
            fallback={t("allRegions")}
            locale={locale}
          />
        </Panel>
      ) : null}

      {trades.length > 0 ? (
        <Panel id={daily.length > 0 ? undefined : "kanallar"}>
          <SectionHeading
            index={tradesIndex}
            eyebrow={t("tradesEyebrow")}
            title={t("tradesTitle")}
            lead={t("tradesLead")}
          />
          <ChannelGrid
            channels={trades}
            join={t("join")}
            fallback={t("allRegions")}
            locale={locale}
          />
        </Panel>
      ) : null}

      {regions.length > 0 ? (
        <Panel id={daily.length + trades.length > 0 ? undefined : "kanallar"}>
          <SectionHeading
            index={regionsIndex}
            eyebrow={t("regionsEyebrow")}
            title={t("regionsTitle")}
            lead={t("regionsLead")}
          />
          <ChannelGrid
            channels={regions}
            join={t("join")}
            fallback={t("allTrades")}
            locale={locale}
            compact
          />
        </Panel>
      ) : null}

      {/* How one vacancy spreads. */}
      <Panel>
        <SectionHeading
          index={flowIndex}
          eyebrow={t("flowEyebrow")}
          title={t("flowTitle")}
        />
        <ol className="mt-10 grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
          {(["s1", "s2", "s3", "s4"] as const).map((s, i) => (
            <li
              key={s}
              className={cn(
                "flex flex-col gap-10 rounded-3xl p-5 sm:p-6",
                i === 2 ? "bg-primary text-primary-foreground" : "bg-muted",
              )}
            >
              <span
                className={cn(
                  "text-sm",
                  i === 2 ? "opacity-70" : "text-muted-foreground",
                )}
              >
                0{i + 1}
              </span>
              <div>
                <h3 className="text-xl font-semibold tracking-tight">
                  {t(`flow.${s}.title`)}
                </h3>
                <p
                  className={cn(
                    "mt-2 text-sm text-pretty",
                    i === 2 ? "opacity-80" : "text-muted-foreground",
                  )}
                >
                  {t(`flow.${s}.body`)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Panel>

      {/* Fake channels. */}
      <Panel>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <SectionHeading
            index={safetyIndex}
            eyebrow={t("safetyEyebrow")}
            title={t("safetyTitle")}
          />
          <ul className="flex flex-col">
            {(["s1", "s2", "s3"] as const).map((s) => (
              <li
                key={s}
                className="border-border flex gap-3 border-t py-4 text-pretty"
              >
                <ShieldCheck className="mt-0.5 size-5 shrink-0" />
                <span>{t(`safety.${s}`)}</span>
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      {/* Employer CTA — volt. */}
      <section className="mt-2 px-2 pb-2 sm:mt-3 sm:px-4 sm:pb-3">
        <div className="bg-primary text-primary-foreground mx-auto grid w-full max-w-7xl overflow-hidden rounded-[2rem] sm:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="flex flex-col gap-6 p-6 sm:p-10 lg:p-14">
            <h2 className="text-[clamp(2rem,4.2vw,3.5rem)] leading-[1.02] font-medium tracking-[-0.04em] text-balance">
              {t("ctaTitle")}
            </h2>
            <p className="max-w-xl opacity-80">{t("ctaBody")}</p>
            <div>
              <Link
                href="/employer/jobs/new"
                className={cn(
                  buttonVariants({ variant: "ink", size: "lg" }),
                  "gap-2",
                )}
              >
                {t("ctaButton")}
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
          <div className="relative hidden min-h-72 sm:block">
            <Image
              src="/images/people/chef.webp"
              alt=""
              fill
              sizes="18rem"
              className="object-contain object-bottom"
            />
          </div>
        </div>
      </section>
    </>
  );
}

function ChannelGrid({
  channels,
  join,
  fallback,
  locale,
  compact = false,
}: {
  channels: PublicTelegramChannel[];
  join: string;
  fallback: string;
  locale: string;
  compact?: boolean;
}) {
  return (
    <ul
      className={cn(
        "mt-10 grid gap-2 sm:gap-3",
        compact
          ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
          : "sm:grid-cols-2 lg:grid-cols-3",
      )}
    >
      {channels.map((c) => {
        const scope =
          [categoryNameLabel(locale, c.categoryName), c.region]
            .filter(Boolean)
            .join(" · ") || fallback;
        const inner = (
          <>
            <div className="flex items-start justify-between gap-3">
              <span className="bg-ink text-ink-accent dark:bg-muted flex size-11 shrink-0 items-center justify-center rounded-full">
                <Send className="size-5" />
              </span>
              {c.url ? (
                <span className="text-foreground inline-flex min-w-0 items-center gap-1 text-sm font-semibold">
                  {/* Two columns on a phone leave no room for the word next
                      to the icon: the arrow alone says it opens elsewhere. */}
                  <span
                    className={compact ? "sr-only sm:not-sr-only" : undefined}
                  >
                    {join}
                  </span>
                  <ArrowUpRight className="size-4 shrink-0" />
                </span>
              ) : null}
            </div>
            <div className="mt-6">
              <p className="text-foreground leading-snug font-semibold">
                {c.title}
              </p>
              {c.handle ? (
                <p className="text-muted-foreground mt-1 text-sm [overflow-wrap:anywhere]">
                  {c.handle}
                </p>
              ) : null}
              {!compact ? (
                <p className="text-muted-foreground mt-3 text-sm">{scope}</p>
              ) : null}
            </div>
          </>
        );
        const cls = "bg-muted block h-full rounded-3xl p-4 sm:p-5";
        return (
          <li key={c.id} className="min-w-0">
            {c.url ? (
              <a
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(cls, "hover:bg-muted/70 transition-colors")}
              >
                {inner}
              </a>
            ) : (
              <div className={cls}>{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

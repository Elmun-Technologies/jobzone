import Image from "next/image";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Briefcase,
  MapPinned,
  Megaphone,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { appLinks } from "@/lib/app-links";

import courierRide from "../../../public/images/hero/courier-ride.webp";

import { Panel, SectionHeading } from "./section-heading";

interface WhereOption {
  key: "Site" | "Channels" | "Bot" | "Map";
  Icon: LucideIcon;
  href: string;
  external: boolean;
}

/**
 * "How do you look for work?" — the four front doors as a list of choices:
 * the site, the Telegram channels, the bot and the map. The bot row renders
 * only when its link is configured (lib/app-links), so no option leads
 * nowhere.
 */
export async function WhereSection({ index }: { index: string }) {
  const t = await getTranslations("home");
  const bot = appLinks().telegramBot;

  const options: WhereOption[] = [
    { key: "Site", Icon: Briefcase, href: "/jobs", external: false },
    { key: "Channels", Icon: Megaphone, href: "/telegram", external: false },
    ...(bot
      ? [{ key: "Bot" as const, Icon: Bot, href: bot, external: true }]
      : []),
    { key: "Map", Icon: MapPinned, href: "/explore", external: false },
  ];

  return (
    <Panel>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:gap-14">
        <div className="min-w-0">
          <SectionHeading
            index={index}
            eyebrow={t("whereEyebrow")}
            title={t("whereTitle")}
            lead={t("whereLead")}
          />
          <ul className="mt-8 flex flex-col gap-2">
            {options.map(({ key, Icon, href, external }, i) => {
              const inner = (
                <>
                  <span className="text-muted-foreground hidden w-6 text-sm sm:inline">
                    {i + 1}
                  </span>
                  <span className="bg-card flex size-11 shrink-0 items-center justify-center rounded-2xl">
                    <Icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-foreground font-semibold">
                      {t(`where${key}`)}
                    </span>
                    {/* Wraps on phones — cut to a few words the line says
                        nothing; one line from sm, where it fits. */}
                    <span className="text-muted-foreground text-sm sm:truncate">
                      {t(`where${key}Body`)}
                    </span>
                  </span>
                  {external ? (
                    <ArrowUpRight className="size-5 shrink-0" />
                  ) : (
                    <ArrowRight className="size-5 shrink-0" />
                  )}
                </>
              );
              const cls =
                "bg-muted hover:bg-border/70 flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors sm:gap-4 sm:px-4";
              return (
                <li key={key}>
                  {external ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cls}
                    >
                      {inner}
                    </a>
                  ) : (
                    <Link href={href} className={cls}>
                      {inner}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        {/* A courier on the road — the people these channels reach — graded
            into the card so it reads as part of the panel, not a sticker.
            Imported statically so the build inlines a blurred preview: the
            photo is far down the page and lazy, and until it arrived (or in
            a full-page capture, which never scrolls to it) the column was a
            bare dark block. */}
        <div className="bg-muted relative hidden min-h-96 overflow-hidden rounded-[1.5rem] lg:block">
          <Image
            src={courierRide}
            alt=""
            fill
            placeholder="blur"
            sizes="(min-width: 1024px) 35vw, 0px"
            className="object-cover object-[35%_center]"
          />
          <div
            aria-hidden
            className="from-card/70 absolute inset-0 bg-gradient-to-t via-transparent to-transparent"
          />
        </div>
      </div>
    </Panel>
  );
}

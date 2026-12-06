import { ArrowUpRight, Send } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { appLinks, hasAnyAppLink } from "@/lib/app-links";

import { SectionHeading } from "./section-heading";

function StoreButton({
  href,
  kicker,
  label,
  icon,
}: {
  href: string;
  kicker: string;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background hover:bg-ink/85 dark:hover:bg-foreground/85 inline-flex h-14 items-center gap-3 rounded-2xl pr-5 pl-4 transition-colors"
    >
      {icon}
      <span className="flex flex-col leading-tight">
        <span className="text-[0.6875rem] opacity-70">{kicker}</span>
        <span className="text-base font-semibold">{label}</span>
      </span>
    </a>
  );
}

const appleIcon = (
  <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-current">
    <path d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.9 1.15 9.16.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74s1.78.74 2.99.72c1.24-.02 2.02-1.12 2.77-2.23.88-1.28 1.24-2.52 1.26-2.58-.03-.01-2.41-.93-2.43-3.68ZM14.08 5.83c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.79 1.02.08 2.05-.52 2.69-1.27Z" />
  </svg>
);
const playIcon = (
  <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-current">
    <path d="M4.2 2.6c-.3.3-.4.7-.4 1.2v16.4c0 .5.1.9.4 1.2l.1.1 9.2-9.2v-.6L4.3 2.5l-.1.1Zm12.4 12.8-3.1-3.1v-.6l3.1-3.1.1.1 3.6 2.1c1 .6 1 1.6 0 2.2l-3.6 2.1-.1.3Zm-.1.1L13.4 12l-9.2 9.4c.3.4.9.4 1.5.1l10.8-6.1m0-6.8L5.7 2.5c-.6-.4-1.2-.3-1.5.1l9.2 9.4 3.1-3.3Z" />
  </svg>
);

// lucide dropped brand marks, so the Instagram glyph is drawn here.
function Instagram({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      className={className}
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" />
    </svg>
  );
}

/**
 * The other front doors — the iOS/Android apps, the Telegram bot and channel,
 * Instagram. Each renders only when its link is configured (lib/app-links),
 * and the whole block hides itself when none is: a store badge to a listing
 * that is not live would be the first dead end a visitor meets.
 */
export async function AppsSection({ index }: { index: string }) {
  const links = appLinks();
  if (!hasAnyAppLink(links)) return null;
  const t = await getTranslations("home");

  const socials = [
    links.telegramBot
      ? { href: links.telegramBot, label: t("appsTelegramBot"), Icon: Send }
      : null,
    links.telegramChannel
      ? {
          href: links.telegramChannel,
          label: t("appsTelegramChannel"),
          Icon: Send,
        }
      : null,
    links.instagram
      ? { href: links.instagram, label: t("appsInstagram"), Icon: Instagram }
      : null,
  ].filter((s) => s !== null);

  return (
    <section className="mt-2 px-2 sm:mt-3 sm:px-4">
      <div className="bg-card text-foreground mx-auto grid w-full max-w-7xl items-center gap-10 overflow-hidden rounded-[2rem] p-6 sm:p-10 lg:grid-cols-[1.2fr_1fr] lg:p-14">
        <div>
          <SectionHeading
            index={index}
            eyebrow={t("appsEyebrow")}
            title={t("appsTitle")}
            lead={t("appsLead")}
          />
          {links.appStore || links.playStore ? (
            <div className="mt-8 flex flex-wrap gap-3">
              {links.appStore ? (
                <StoreButton
                  href={links.appStore}
                  kicker="Download on the"
                  label="App Store"
                  icon={appleIcon}
                />
              ) : null}
              {links.playStore ? (
                <StoreButton
                  href={links.playStore}
                  kicker="Get it on"
                  label="Google Play"
                  icon={playIcon}
                />
              ) : null}
            </div>
          ) : null}
        </div>

        {socials.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {socials.map(({ href, label, Icon }) => (
              <li key={href}>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group bg-muted text-foreground hover:bg-border/70 flex items-center gap-4 rounded-3xl p-4 transition-colors sm:p-5"
                >
                  <span className="bg-ink text-ink-foreground dark:bg-foreground dark:text-background flex size-12 shrink-0 items-center justify-center rounded-2xl">
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{label}</span>
                    <span className="text-muted-foreground block truncate text-sm">
                      {href.replace(/^https:\/\/(www\.)?/, "")}
                    </span>
                  </span>
                  <ArrowUpRight className="size-5 shrink-0 transition-transform group-hover:rotate-45" />
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

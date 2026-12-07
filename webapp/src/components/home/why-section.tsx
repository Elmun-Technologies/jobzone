import { BadgeCheck, Banknote, MapPinned, UserRoundX } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Panel, SectionHeading } from "./section-heading";

/**
 * Four promises, each one something the product actually enforces: salary is
 * a required field, sign-in is asked only at the final action, verification
 * is an admin-only flag, and every vacancy with an address is on the map.
 */
const ITEMS = [
  { key: "salary", Icon: Banknote },
  { key: "noSignup", Icon: UserRoundX },
  { key: "verified", Icon: BadgeCheck },
  { key: "near", Icon: MapPinned },
] as const;

export async function WhySection({ index }: { index: string }) {
  const t = await getTranslations("home");
  return (
    <Panel>
      <SectionHeading
        index={index}
        eyebrow={t("whyEyebrow")}
        title={t("whyTitle")}
      />
      <ul className="mt-10 grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
        {ITEMS.map(({ key, Icon }, i) => (
          <li
            key={key}
            className="group bg-muted relative isolate flex flex-col gap-10 overflow-hidden rounded-3xl p-5 transition-transform duration-300 hover:-translate-y-1 sm:p-6"
          >
            {/* A volt glow that wakes on hover — the card's one light. */}
            <span
              aria-hidden
              className="bg-primary/25 absolute -top-16 -right-16 -z-10 size-40 rounded-full opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-100"
            />
            <div className="flex items-center justify-between">
              <span className="bg-card group-hover:bg-primary group-hover:text-primary-foreground flex size-12 items-center justify-center rounded-2xl transition-colors">
                <Icon className="size-5" />
              </span>
              <span className="text-muted-foreground text-sm tabular-nums">
                0{i + 1}
              </span>
            </div>
            <div>
              <h3 className="text-foreground text-xl font-semibold tracking-tight">
                {t(`why.${key}.title`)}
              </h3>
              <p className="text-muted-foreground mt-2 text-sm text-pretty">
                {t(`why.${key}.body`)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

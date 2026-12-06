import { Check } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

/**
 * The frame every auth page sits in: on a wide screen a photo of people at
 * work beside the form (the reason to sign in, not a blank page around a
 * form); on a phone just the form, close to the top.
 */
export async function AuthShell({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("auth");
  const points = [t("shellPoint1"), t("shellPoint2"), t("shellPoint3")];
  return (
    <section className="px-2 pt-2 pb-10 sm:px-4 sm:pt-3">
      <div className="mx-auto grid w-full max-w-[96rem] gap-2 sm:gap-3 lg:min-h-[min(48rem,calc(100svh-6rem))] lg:grid-cols-[1.1fr_1fr]">
        <div className="dark bg-ink text-foreground relative isolate hidden overflow-hidden rounded-[2.5rem] lg:flex lg:flex-col lg:justify-end lg:p-12">
          <Image
            src="/images/hero/courier-boxes.webp"
            alt=""
            fill
            sizes="50vw"
            className="-z-20 object-cover object-[40%_center]"
          />
          <div
            aria-hidden
            className="from-background via-background/60 absolute inset-0 -z-10 bg-gradient-to-t to-transparent"
          />
          <p className="text-foreground text-[clamp(2.5rem,4vw,4rem)] leading-[0.98] font-light tracking-[-0.05em] text-balance">
            {t("shellTitle")}{" "}
            <span className="text-primary-ink">{t("shellAccent")}</span>
          </p>
          <p className="text-foreground/70 mt-4 max-w-md text-pretty">
            {t("shellBody")}
          </p>
          <ul className="mt-8 flex flex-wrap gap-2">
            {points.map((p) => (
              <li
                key={p}
                className="text-foreground inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3.5 py-2 text-sm backdrop-blur"
              >
                <Check className="text-primary-ink size-4" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-card relative isolate flex flex-col justify-center overflow-hidden rounded-[2rem] px-5 py-10 sm:rounded-[2.5rem] sm:px-10 lg:px-16">
          <span
            aria-hidden
            className="bg-primary/10 absolute -top-40 -right-32 -z-10 size-[28rem] rounded-full blur-3xl"
          />
          <div className="mx-auto w-full max-w-md">{children}</div>
        </div>
      </div>
    </section>
  );
}

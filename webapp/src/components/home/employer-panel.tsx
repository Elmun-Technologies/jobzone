import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { SectionHeading } from "./section-heading";

/** The employer side's door on the home page — the black panel. */
export async function EmployerPanel({ index }: { index: string }) {
  const t = await getTranslations("home");
  const tn = await getTranslations("nav");
  return (
    <section className="mt-2 px-2 sm:mt-3 sm:px-4">
      <div className="bg-ink mx-auto grid w-full max-w-7xl gap-8 overflow-hidden rounded-[2rem] p-6 sm:p-10 lg:grid-cols-[1.3fr_1fr] lg:p-14">
        <div className="flex flex-col">
          <SectionHeading
            tone="onInk"
            index={index}
            eyebrow={tn("business")}
            title={t("employerTitle")}
            lead={t("employerBody")}
          />
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/employer/jobs/new"
              className={cn(
                buttonVariants({ variant: "primary", size: "lg" }),
                "gap-2",
              )}
            >
              {t("employerCta")}
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/employer"
              className="text-ink-foreground inline-flex h-12 items-center rounded-full border border-white/25 px-8 font-semibold transition-colors hover:bg-white/10"
            >
              {t("employerHow")}
            </Link>
          </div>
        </div>
        <div className="relative min-h-64 overflow-hidden rounded-3xl">
          <Image
            src="/images/jobs/warehouse2.webp"
            alt=""
            fill
            sizes="(min-width: 1024px) 35vw, 100vw"
            className="object-cover"
          />
        </div>
      </div>
    </section>
  );
}

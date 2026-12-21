import { getTranslations } from "next-intl/server";
import { ArrowUpRight, ShieldCheck, FileText } from "lucide-react";

import { Container } from "@/components/ui/container";
import { CookieSettingsButton } from "@/components/consent/cookie-settings-button";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import type { LegalDocument } from "@/lib/legal";

export async function LegalArticle({
  doc,
  privacy = false,
}: {
  doc: LegalDocument;
  privacy?: boolean;
}) {
  const t = await getTranslations("settings");
  const Icon = privacy ? ShieldCheck : FileText;
  return (
    <Container className="max-w-5xl py-8 md:py-12">
      <article>
        <div className="text-muted-foreground flex items-center gap-2 text-sm">
          <Icon aria-hidden className="text-primary-ink size-5" />
          <time dateTime={doc.effectiveDate}>
            {formatDate(doc.effectiveDate)}
          </time>
        </div>
        <h1 className="mt-3 text-[clamp(1.7rem,5vw,3.8rem)] leading-tight font-light tracking-[-0.045em] break-words">
          {doc.title}
        </h1>
        <p className="mt-3 max-w-2xl leading-relaxed">{doc.intro}</p>
        <address className="text-muted-foreground mt-3 max-w-2xl text-sm leading-relaxed not-italic">
          {t("privacy.operator")} · {t("privacy.taxId")} 310613631
          <br />
          Toshkent shahri, Yashnobod tumani, Semurg‘ MFY, Parkent ko‘chasi,
          30V-uy
        </address>
        {privacy && (
          <div className="mt-6 flex flex-wrap items-center gap-2 text-sm font-semibold">
            <Link
              prefetch={false}
              href="/account/settings#visibility"
              className="bg-primary text-primary-foreground inline-flex min-h-11 items-center gap-1 rounded-full px-4 py-2"
            >
              {t("privacy.manage")}{" "}
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
            <CookieSettingsButton className="border-border min-h-11 rounded-full border px-4 py-2" />
            <a
              className="px-2 py-3 underline underline-offset-4"
              href="#rights"
            >
              {t("privacy.rights")}
            </a>
          </div>
        )}
        <div className="mt-9 grid gap-6 lg:grid-cols-[16rem_1fr] lg:gap-12">
          <nav
            aria-label={doc.title}
            className="lg:sticky lg:top-28 lg:max-h-[70vh] lg:self-start lg:overflow-y-auto"
          >
            <ol className="bg-muted rounded-2xl px-4 py-3">
              {doc.sections.map((s) => (
                <li key={s.id}>
                  <a
                    className="block py-2.5 text-sm underline-offset-4 hover:underline"
                    href={"#" + s.id}
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="min-w-0 space-y-8">
            {doc.sections.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-28">
                <h2 className="text-xl font-semibold tracking-tight">
                  {s.title}
                </h2>
                {s.paragraphs.map((p, i) => (
                  <p
                    key={i}
                    className="text-foreground/85 mt-3 text-[15px] leading-7"
                  >
                    {p}
                  </p>
                ))}
              </section>
            ))}
            <footer className="border-border rounded-2xl border p-5">
              <p className="text-sm">{doc.contactLead}</p>
              <a
                className="text-primary-ink inline-block py-3 font-semibold underline underline-offset-4"
                href={
                  "mailto:" +
                  doc.contactEmail +
                  "?subject=" +
                  encodeURIComponent(doc.title)
                }
              >
                {doc.contactEmail}
              </a>
              {privacy && (
                <div>
                  <Link
                    prefetch={false}
                    className="inline-block py-2 text-sm underline underline-offset-4"
                    href="/account/settings#delete-account"
                  >
                    {t("deleteCta")}
                  </Link>
                </div>
              )}
            </footer>
          </div>
        </div>
      </article>
    </Container>
  );
}

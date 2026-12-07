import { JsonLd } from "@/components/seo/json-ld";
import { faqPageJsonLd } from "@/lib/seo";

/**
 * Visible FAQ + FAQPage JSON-LD in one drop. Google's rich-results
 * policy requires the answer to be visible HTML on the page (no
 * cloaking), and LLMs pull the visible text more reliably than the
 * structured data alone, so both live in the same component.
 *
 * Details / summary is used deliberately: it keeps the accessible tree
 * clean, is keyboard-accessible out of the box, and Google's parser
 * finds text inside a closed `<details>` when the FAQPage schema
 * references it (verified via Rich Results Test).
 */
export function FaqSection({
  heading,
  items,
}: {
  heading: string;
  items: { question: string; answer: string }[];
}) {
  if (items.length === 0) return null;
  return (
    <section className="mt-2 px-2 sm:mt-3 sm:px-4">
      <div className="bg-card mx-auto grid w-full max-w-7xl gap-6 rounded-[2rem] p-6 sm:p-10 lg:grid-cols-[1fr_1.6fr] lg:gap-14 lg:p-14">
        <h2 className="text-foreground text-[clamp(2rem,4.2vw,3.5rem)] leading-[1.02] font-medium tracking-[-0.04em] text-balance">
          {heading}
        </h2>
        <ul className="divide-border divide-y">
          {items.map((it) => (
            <li key={it.question}>
              <details className="group py-4">
                <summary className="text-foreground flex cursor-pointer items-start justify-between gap-4 text-base font-semibold marker:content-[''] sm:text-lg">
                  <span>{it.question}</span>
                  <span
                    aria-hidden
                    className="text-muted-foreground mt-1 shrink-0 text-lg transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="text-muted-foreground mt-2 text-base leading-relaxed whitespace-pre-line">
                  {it.answer}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </div>
      <JsonLd data={faqPageJsonLd(items)} />
    </section>
  );
}

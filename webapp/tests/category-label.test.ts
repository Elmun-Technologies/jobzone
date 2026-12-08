import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  CATEGORY_LABELS,
  categoryLabel,
  categoryNameLabel,
} from "@/lib/category-label";

const arb = (locale: string): Record<string, string> =>
  JSON.parse(
    readFileSync(
      join(process.cwd(), "..", `lib/localization/l10n/app_${locale}.arb`),
      "utf8",
    ),
  );

// slug → the ARB key category_label.dart reads for it.
const arbKey = (slug: string) =>
  "category" +
  slug
    .split("-")
    .map((p) => (p === "hr" ? "Hr" : p[0].toUpperCase() + p.slice(1)))
    .join("");

describe("categoryLabel", () => {
  it("says what the mobile app says, in every language", () => {
    for (const locale of ["uz", "ru", "en"] as const) {
      const strings = arb(locale);
      for (const [slug, labels] of Object.entries(CATEGORY_LABELS)) {
        expect(labels[locale], `${locale} ${slug}`).toBe(strings[arbKey(slug)]);
      }
    }
  });

  it("covers every trade the seed creates", () => {
    const seed = readFileSync(
      join(process.cwd(), "..", "supabase/seed.sql"),
      "utf8",
    );
    const slugs = [...seed.matchAll(/\('[^']+',\s*'([a-z-]+)',/g)].map(
      (m) => m[1],
    );
    expect(slugs.length).toBeGreaterThan(20);
    for (const slug of slugs) expect(CATEGORY_LABELS).toHaveProperty(slug);
  });

  it("resolves by slug, by seed name and by any label", () => {
    expect(categoryLabel("uz", { slug: "construction" })).toBe("Qurilish");
    expect(categoryLabel("uz", { name: "Construction" })).toBe("Qurilish");
    expect(categoryLabel("ru", { name: "Drivers" })).toBe("Водители");
    // Renamed in the CMS to its Uzbek label, apostrophe variant and all.
    expect(categoryLabel("en", { name: "Qo'riqlash" })).toBe("Security");
    expect(categoryLabel("ru", { name: "  restaurants &  hospitality " })).toBe(
      "Рестораны и гостеприимство",
    );
  });

  it("leaves an unknown trade as stored", () => {
    expect(categoryLabel("ru", { slug: "tibbiyot", name: "Tibbiyot" })).toBe(
      "Tibbiyot",
    );
    expect(categoryNameLabel("ru", null)).toBeNull();
    expect(categoryNameLabel("xx", "Warehouse")).toBe("Ombor");
  });
});

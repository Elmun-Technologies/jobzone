import { describe, expect, it } from "vitest";

import {
  COLLECTIONS,
  QUICK_COLLECTIONS,
  collectionBySlug,
  collectionCopy,
  collectionPath,
  collectionTitleIn,
} from "@/lib/collections";
import { UZ_REGION_NAMES } from "@/lib/uz-districts";

describe("collections", () => {
  it("has unique, URL-safe slugs", () => {
    const slugs = COLLECTIONS.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("filters the feed on something in every collection", () => {
    for (const c of COLLECTIONS) {
      expect(Object.keys(c.query).length).toBeGreaterThan(0);
      expect(c.jobsParams).toMatch(/^[a-zA-Z]+=[\w]+$/);
    }
  });

  it("has full copy in every locale, with its own text per page", () => {
    for (const locale of ["uz", "ru", "en"] as const) {
      const summaries = new Set<string>();
      for (const c of COLLECTIONS) {
        const copy = c.copy[locale];
        expect(copy.name && copy.title && copy.intro).toBeTruthy();
        expect(copy.summary.length).toBeLessThanOrEqual(200);
        expect(copy.titleIn).toMatch(/\{city(In)?\}/);
        expect(copy.faq).toHaveLength(3);
        summaries.add(copy.summary);
      }
      expect(summaries.size).toBe(COLLECTIONS.length);
    }
  });

  it("falls back to Uzbek copy for an unknown locale", () => {
    const c = collectionBySlug("vahta")!;
    expect(collectionCopy(c, "de")).toBe(c.copy.uz);
    expect(collectionBySlug("nope")).toBeNull();
  });

  it("builds region paths with the /hudud slugs", () => {
    expect(collectionPath("tajribasiz")).toBe("toplam/tajribasiz");
    expect(collectionPath("vahta", "Farg'ona")).toBe("toplam/vahta/fargona");
    expect(collectionPath("vahta", UZ_REGION_NAMES[0])).toBe(
      "toplam/vahta/toshkent-shahri",
    );
  });

  it("fills the place into the region heading", () => {
    const c = collectionBySlug("tajribasiz")!;
    const place = { name: "Samarqand", in: "Samarqand" };
    expect(collectionTitleIn(c.copy.uz, place)).toBe(
      "Samarqandda tajribasiz ish",
    );
    expect(
      collectionTitleIn(c.copy.ru, { name: "Самарканд", in: "Самарканде" }),
    ).toBe("Работа без опыта в Самарканде");
  });

  it("points every home quick pick at a real collection", () => {
    for (const q of QUICK_COLLECTIONS)
      expect(collectionBySlug(q.slug)).not.toBeNull();
  });
});

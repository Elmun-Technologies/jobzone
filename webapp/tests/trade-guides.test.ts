import { describe, expect, it } from "vitest";

import { CATEGORY_LABELS } from "@/lib/category-label";
import { TRADE_GUIDES, tradeGuide } from "@/lib/trade-guides";

const LOCS = ["uz", "ru", "en"] as const;

describe("trade guides", () => {
  it("cover exactly the trades the label table knows", () => {
    expect(Object.keys(TRADE_GUIDES).sort()).toEqual(
      Object.keys(CATEGORY_LABELS).sort(),
    );
  });

  it("are complete in every language, with matching list sizes", () => {
    for (const [slug, guide] of Object.entries(TRADE_GUIDES)) {
      for (const loc of LOCS) {
        const g = guide[loc];
        const at = `${slug}/${loc}`;
        expect(g.summary.length, at).toBeGreaterThan(60);
        // Doubles as the meta description: keep it inside what results show.
        expect(g.summary.length, at).toBeLessThanOrEqual(175);
        expect(g.roles.length, at).toBeGreaterThanOrEqual(4);
        expect(g.tips.length, at).toBeGreaterThanOrEqual(3);
        expect(g.roles.length, at).toBe(guide.uz.roles.length);
        expect(g.tips.length, at).toBe(guide.uz.tips.length);
        for (const text of [g.summary, ...g.roles, ...g.tips]) {
          expect(text.trim(), at).toBe(text);
          expect(text, at).not.toMatch(/[{}]/);
        }
        expect(new Set(g.roles).size, at).toBe(g.roles.length);
      }
    }
  });

  it("write Uzbek with the oʻ/gʻ and ʼ letters, not ASCII quotes", () => {
    for (const [slug, guide] of Object.entries(TRADE_GUIDES)) {
      const g = guide.uz;
      for (const text of [g.summary, ...g.roles, ...g.tips]) {
        expect(text, slug).not.toMatch(/['‘’`]/);
      }
    }
  });

  it("are distinct from trade to trade", () => {
    const summaries = Object.values(TRADE_GUIDES).map((g) => g.uz.summary);
    expect(new Set(summaries).size).toBe(summaries.length);
  });

  it("resolve by slug, fall back to Uzbek, and skip unknown trades", () => {
    expect(tradeGuide("ru", "driver")?.roles).toContain("Водитель такси");
    expect(tradeGuide("de", "driver")).toBe(TRADE_GUIDES.driver.uz);
    expect(tradeGuide("uz", "made-up")).toBeNull();
    expect(tradeGuide("uz", null)).toBeNull();
  });
});

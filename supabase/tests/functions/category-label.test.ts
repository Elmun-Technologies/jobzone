import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { CATEGORY_LABELS, categoryLabel } from "../../functions/_shared/category-label.ts";

// The web's table (webapp/src/lib/category-label.ts) is the one the app's ARB
// strings are tested against; the bot must say the same words.
const WEB = readFileSync(new URL("../../../webapp/src/lib/category-label.ts", import.meta.url), "utf8");

function webLabels(): Map<string, { uz: string; ru: string }> {
  const block = WEB.slice(WEB.indexOf("const LABELS"), WEB.indexOf("/** Every name"));
  const out = new Map<string, { uz: string; ru: string }>();
  const entry = /(?:"([a-z-]+)"|([a-z]+)):\s*\{\s*seed:\s*"[^"]*",\s*uz:\s*"([^"]*)",\s*ru:\s*"([^"]*)"/g;
  for (const m of block.matchAll(entry)) out.set(m[1] ?? m[2], { uz: m[3], ru: m[4] });
  return out;
}

describe("category labels", () => {
  it("say the same words as the web, for the same trades", () => {
    const web = webLabels();
    assert.ok(web.size >= 20, `parsed ${web.size} trades from the web table`);
    assert.deepEqual(Object.fromEntries(web), CATEGORY_LABELS);
  });

  it("label by slug, and nothing for an unknown or missing trade", () => {
    assert.equal(categoryLabel("construction", "uz"), "Qurilish");
    assert.equal(categoryLabel("construction", "ru"), "Строительство");
    assert.equal(categoryLabel("added-in-cms", "uz"), null);
    assert.equal(categoryLabel(null, "ru"), null);
  });
});

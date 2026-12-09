import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  AUTO_FLAG_LABEL,
  autoFlagCodes,
  autoFlagText,
} from "@/lib/admin/auto-flags";

describe("automatic scam flags in the report queue", () => {
  it("reads the codes of a report with no reporter", () => {
    expect(autoFlagCodes("auto: upfront_fee, pyramid_crypto", false)).toEqual([
      "upfront_fee",
      "pyramid_crypto",
    ]);
  });

  it("leaves a person's report alone, even one that starts with auto:", () => {
    expect(autoFlagCodes("auto: upfront_fee", true)).toBeNull();
    expect(autoFlagCodes("Firibgar, pul soʻradi", false)).toBeNull();
    expect(autoFlagCodes(null, false)).toBeNull();
  });

  it("labels every code the database files, unknown ones as they are", () => {
    // Every code the migration can file, read from the SQL itself.
    const sql = readFileSync(
      join(__dirname, "../../supabase/migrations/0106_job_scam_flags.sql"),
      "utf8",
    );
    const codes = [...sql.matchAll(/array_append\(out, '([a-z_]+)'\)/g)].map(
      (m) => m[1],
    );
    expect(codes.length).toBeGreaterThanOrEqual(6);
    for (const code of codes) expect(AUTO_FLAG_LABEL[code]).toBeTruthy();
    expect(Object.keys(AUTO_FLAG_LABEL).sort()).toEqual([...codes].sort());
    expect(autoFlagText(["upfront_fee", "new_code"])).toBe(
      `${AUTO_FLAG_LABEL.upfront_fee} · new_code`,
    );
  });
});

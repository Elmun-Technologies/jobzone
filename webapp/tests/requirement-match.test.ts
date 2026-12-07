import { describe, expect, it } from "vitest";

import { requirementMatch } from "@/lib/requirement-match";

const job = {
  skills: ["Forklift", "Excel "],
  languages: [{ code: "ru" }, { code: "uz" }],
  salaryMin: 4_000_000,
  salaryMax: 6_000_000,
  currency: "UZS",
};
const cand = {
  skills: ["forklift"],
  languages: { uz: "native", ru: "none" },
  desiredPayMin: 5_000_000,
  desiredPayCurrency: "UZS",
};

describe("requirementMatch", () => {
  it("compares only what the vacancy sets", () => {
    const m = requirementMatch(
      {
        skills: [],
        languages: [],
        salaryMin: null,
        salaryMax: null,
        currency: "UZS",
      },
      cand,
    );
    expect(m).toEqual({ rows: [], met: 0, total: 0 });
  });

  it("counts skills case-insensitively and treats 'none' as not spoken", () => {
    const m = requirementMatch(job, cand);
    expect(m.rows).toEqual([
      { key: "skills", met: false, have: 1, need: 2 },
      { key: "languages", met: false, have: 1, need: 2, missing: ["ru"] },
      {
        key: "pay",
        met: true,
        want: 5_000_000,
        offer: 6_000_000,
        currency: "UZS",
      },
    ]);
    expect(m.met).toBe(1);
    expect(m.total).toBe(3);
  });

  it("an expectation above the offer is not met; another currency is skipped", () => {
    expect(
      requirementMatch(job, { ...cand, desiredPayMin: 7_000_000 }).rows.at(-1),
    ).toMatchObject({ key: "pay", met: false });
    expect(
      requirementMatch(job, { ...cand, desiredPayCurrency: "USD" }).rows.map(
        (r) => r.key,
      ),
    ).toEqual(["skills", "languages"]);
  });
});

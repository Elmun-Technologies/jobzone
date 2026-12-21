import { describe, expect, it } from "vitest";

import {
  formatDate,
  salaryPill,
  salaryRangeUzsText,
  salaryText,
} from "@/lib/format";

import { makeJob } from "./fixtures";

const base = makeJob();

describe("salaryText", () => {
  it("includes the chosen unit exactly once on daily and monthly cards", () => {
    expect(
      salaryText({ ...base, salaryPeriod: "day", salaryMax: 180000 }, "kuniga"),
    ).toBe("180 000 soʻm kuniga");
    expect(
      salaryText(
        { ...base, salaryPeriod: "month", salaryMax: 5500000 },
        "oyiga",
      ),
    ).toBe("5 500 000 soʻm oyiga");
  });
  it("returns null when no salary is set", () => {
    expect(salaryText(base)).toBeNull();
  });

  it("formats a UZS range with grouped digits and suffix", () => {
    expect(
      salaryText({ ...base, salaryMin: 3000000, salaryMax: 5000000 }),
    ).toBe("3 000 000 - 5 000 000 soʻm");
  });

  it("shows one figure when both ends are the same", () => {
    expect(salaryText({ ...base, salaryMin: 200000, salaryMax: 200000 })).toBe(
      "200 000 soʻm",
    );
  });

  it("formats a USD minimum with the symbol prefix", () => {
    expect(
      salaryText({
        ...base,
        currency: "USD",
        salaryMin: 2500,
        salaryMax: null,
      }),
    ).toBe("$2 500+");
  });
});

describe("formatDate", () => {
  it("formats an ISO date as dd.mm.yyyy (UTC)", () => {
    expect(formatDate("2026-06-20T09:00:00Z")).toBe("20.06.2026");
  });

  it("returns empty string for null", () => {
    expect(formatDate(null)).toBe("");
  });
});

describe("money in the reader's language", () => {
  const job = { ...base, salaryMin: 4200000, salaryMax: 6000000 };

  it("names the som per locale", () => {
    expect(salaryText(job, null, "uz")).toBe("4 200 000 - 6 000 000 soʻm");
    expect(salaryText(job, null, "ru")).toBe("4 200 000 - 6 000 000 сум");
    expect(salaryText(job, null, "en")).toBe("4 200 000 - 6 000 000 UZS");
  });

  it("abbreviates millions per locale, with the locale's decimal mark", () => {
    const pill = { ...base, salaryMin: 4200000 };
    expect(salaryPill(pill, "uz")).toBe("4,2 mln");
    expect(salaryPill(pill, "ru")).toBe("4,2 млн");
    expect(salaryPill(pill, "en")).toBe("4.2 mln");
    expect(salaryRangeUzsText(3_500_000, 5_700_000, "ru")).toBe(
      "3,5 – 5,7 млн сум",
    );
  });

  it("keeps a dollar amount as it is in every locale", () => {
    const usd = { ...base, salaryMin: 1500, currency: "USD" };
    expect(salaryText(usd, null, "ru")).toBe("$1 500+");
  });
});

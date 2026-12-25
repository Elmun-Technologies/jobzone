import { describe, expect, it } from "vitest";

import { moneySheet, stamp, toCsv } from "@/lib/admin/export";
import {
  change,
  itemLabel,
  marketVerdict,
  share,
  shortNumber,
  timelineLabel,
  tradeName,
  waitText,
} from "@/lib/admin/insights";
import { monthOf, periodOf, periodText } from "@/lib/admin/period";

/** 25 December 2026, 02:00 in Tashkent; still the 24th in UTC. */
const NOW = Date.parse("2026-12-24T21:00:00Z");

describe("statistics wording", () => {
  it("never divides by nothing", () => {
    expect(share(3, 0)).toBe("—");
    expect(share(1, 1000)).toBe("<1%");
    expect(share(0, 10)).toBe("0%");
    expect(share(1, 3)).toBe("33%");
    expect(change(5, 0)).toBeNull();
    expect(change(5, 10)).toBe("−50%");
    expect(change(15, 10)).toBe("+50%");
  });
  it("reads waits, steps, trades and tariffs", () => {
    expect(shortNumber(1_250_000)).toBe("1,3 mln");
    expect(shortNumber(350_000)).toBe("350 ming");
    expect(shortNumber(9_999)).toBe("9 999");
    expect(waitText(null)).toBe("—");
    expect(waitText(0.2)).toBe("1 soatdan kam");
    expect(waitText(72)).toBe("3 kun");
    expect(timelineLabel("application_interview")).toBe("Ariza: suhbat");
    expect(tradeName("Oshpaz")).toBe("Oshpaz");
    expect(tradeName("~")).toBe("Boshqa: kategoriyasiz");
    expect(tradeName("~Construction")).toBe("Boshqa: Qurilish");
    expect(itemLabel({ service: "ai_interviews", item: "10" })).toBe(
      "10 ta suhbat",
    );
  });
});

describe("statistics period", () => {
  const of = (sp: Record<string, string>) => {
    const p = periodOf(sp, NOW);
    return [p.from, p.to, p.days];
  };
  it("counts presets in Tashkent days", () => {
    expect(of({})).toEqual(["2026-11-26", "2026-12-25", 30]);
    expect(of({ p: "junk" })).toEqual(of({}));
    expect(of({ p: "today" })).toEqual(["2026-12-25", "2026-12-25", 1]);
    expect(of({ p: "yesterday" })).toEqual(["2026-12-24", "2026-12-24", 1]);
    expect(of({ p: "this_month" })).toEqual(["2026-12-01", "2026-12-25", 25]);
    expect(of({ p: "last_month" })).toEqual(["2026-11-01", "2026-11-30", 30]);
    expect(of({ p: "year" })[2]).toBe(365);
  });
  it("takes any two dates and repairs what makes no sense", () => {
    expect(of({ from: "2026-10-03", to: "2026-10-09" })).toEqual([
      "2026-10-03",
      "2026-10-09",
      7,
    ]);
    expect(of({ from: "2026-10-09", to: "2026-10-03" })[0]).toBe("2026-10-03");
    expect(of({ from: "2026-12-20", to: "2027-05-01" })[1]).toBe("2026-12-25");
    expect(of({ from: "2027-05-01", to: "2027-05-02" })).toEqual([
      "2026-12-25",
      "2026-12-25",
      1,
    ]);
    expect(of({ from: "2026-02-31", to: "x" })).toEqual(of({}));
    expect(of({ from: "2020-01-01" })[2]).toBe(801);
  });
  it("keeps the period in links", () => {
    expect(periodOf({}, NOW).query).toEqual({});
    expect(periodOf({ p: "week" }, NOW).query).toEqual({ p: "week" });
    const own = periodOf({ from: "2026-10-03", to: "2026-10-09" }, NOW);
    expect(own.query).toEqual({ from: "2026-10-03", to: "2026-10-09" });
    expect(own.preset).toBeNull();
    expect(periodText(own)).toBe("03.10.2026 – 09.10.2026");
  });
  it("lays out a month from Monday", () => {
    const dec = monthOf(undefined, NOW);
    expect(dec).toMatchObject({
      month: "2026-12",
      title: "Dekabr 2026",
      prev: "2026-11",
      next: null,
      days: 31,
      lead: 1,
    });
    expect(monthOf("2026-02", NOW)).toMatchObject({
      days: 28,
      lead: 6,
      next: "2026-03",
    });
    expect(monthOf("2027-03", NOW).month).toBe("2026-12");
  });
});

describe("market verdict", () => {
  const all = { open: 100, views: 1000 };
  it("compares one vacancy's interest with the average", () => {
    expect(marketVerdict({ open: 20, views: 60, seekers: 0 }, all)).toBe(
      "short",
    );
    expect(marketVerdict({ open: 20, views: 200, seekers: 0 }, all)).toBe(
      "even",
    );
    expect(marketVerdict({ open: 20, views: 600, seekers: 0 }, all)).toBe(
      "crowded",
    );
  });
  it("sees people looking for work nobody offers", () => {
    expect(marketVerdict({ open: 0, views: 0, seekers: 15 }, all)).toBe(
      "crowded",
    );
  });
  it("says nothing on too little", () => {
    expect(marketVerdict({ open: 4, views: 0, seekers: 1 }, all)).toBe("few");
    expect(
      marketVerdict(
        { open: 20, views: 0, seekers: 9 },
        { open: 100, views: 3 },
      ),
    ).toBe("few");
  });
});

describe("export for Excel", () => {
  it("defuses formulas and quotes separators", () => {
    const csv = toCsv(
      ["A", "B"],
      [
        ["=HYPERLINK(1)", 'Ali; "MChJ"'],
        [-5.5, null],
      ],
    );
    expect(csv).toBe(
      '\ufeffA;B\r\n\'=HYPERLINK(1);"Ali; ""MChJ"""\r\n-5,5;\r\n',
    );
  });
  it("writes a payment as a person reads it", () => {
    expect(stamp("2026-12-24T21:00:00+00:00")).toBe("2026-12-25 02:00");
    const { head, rows } = moneySheet([
      {
        at: "2026-12-24T21:00:00Z",
        cash: true,
        service: "subscription",
        item: "employer_pro",
        provider: "click",
        amount: -300000,
        payer: "p",
        name: "Pul Co",
        source: "telegram",
        ref: "r",
      },
    ]);
    expect(rows[0]).toHaveLength(head.length);
    expect(rows[0].slice(1, 7)).toEqual([
      "Qaytarilgan",
      "Obuna",
      "Ish beruvchi · Pro",
      "Click",
      -300000,
      "Pul Co",
    ]);
  });
});

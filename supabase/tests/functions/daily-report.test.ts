import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type DailyReport,
  dailyReportMessage,
  dayName,
  headline,
  idea,
  reportDay,
  spark,
  trend,
} from "../../functions/_shared/daily-report.ts";
import { onReportCommand } from "../../functions/_shared/daily-report-send.ts";

const none = {
  visits: 0, seekers: 0, employers: 0, resumes: 0, applications: 0, hired: 0,
  jobs: 0, own_jobs: 0, views: 0, cash: 0, payments: 0,
};
const report = (over: Partial<DailyReport> = {}): DailyReport => ({
  day: "2026-12-24",
  now: { ...none, visits: 1240, seekers: 15, employers: 3, resumes: 9, applications: 22, jobs: 140, own_jobs: 6 },
  before: { ...none, visits: 7000, applications: 140, own_jobs: 42 },
  week: null,
  line: [700, 900, 800, 1000, 950, 1100, 1240],
  sources: [{ source: "telegram", n: 620 }, { source: "google", n: 310 }],
  top_job: { id: "j1", title: "Haydovchi <B, C>", company: "Yuk & Co", views: 320 },
  gap: null,
  todo: { reports: 0, claims: 0, verifications: 0, topups: 0, waiting: 0, import_stopped: false },
  ...over,
});
const text = (r: DailyReport, opts = {}) => dailyReportMessage(r, "https://www.yollla.uz", opts).text;

describe("daily report", () => {
  it("knows the day in Tashkent", () => {
    const morning = Date.parse("2026-12-25T03:30:00Z");
    assert.equal(reportDay(morning), "2026-12-24");
    assert.equal(reportDay(Date.parse("2026-12-24T20:00:00Z"), 0), "2026-12-25");
    assert.equal(dayName("2026-12-24"), "24-dekabr, payshanba");
  });

  it("compares with a usual day only when there is one", () => {
    assert.equal(trend(5, 1), "");
    assert.equal(trend(105, 100), " (odatdagidek)");
    assert.equal(trend(135, 100), " ▲ odatdagidan 35% koʻp");
    assert.equal(trend(50, 100), " ▼ odatdagidan 50% kam");
    assert.equal(spark([0, 0]), "");
    assert.equal(spark([0, 1, 700]), "▁▂█");
  });

  it("writes the numbers, escapes titles and links to the panel", () => {
    const t = text(report());
    assert.match(t, /Xayrli tong/);
    assert.match(t, /Tashrif: <b>1 240<\/b> ▲ odatdagidan 24% koʻp/);
    assert.match(t, /Telegram 50% · Google 25%/);
    assert.match(t, /Haydovchi &lt;B, C&gt;<\/a> \(Yuk &amp; Co\), 320 marta/);
    assert.match(t, /Sizni kutayotgan ish yoʻq/);
    assert.doesNotMatch(t, /Tushum|soʻm|Hafta yakuni|NaN|undefined|null/);
    assert.ok(t.length < 4096);
    const urls = dailyReportMessage(report(), "https://www.yollla.uz").buttons.flat().map((b) => b.url);
    assert.ok(urls.includes("https://www.yollla.uz/uz/admin/analytics?from=2026-12-24&to=2026-12-24"));
  });

  it("puts the best news first", () => {
    const with_ = (n: object) => headline(report({ now: { ...none, visits: 100, ...n } }));
    assert.match(with_({ hired: 2, cash: 9 }), /2 kishi/);
    assert.match(with_({ cash: 450000 }), /450 000 soʻm/);
    assert.match(headline(report()), /eng gavjum/);
    assert.match(with_({}), /tinch kun/);
  });

  it("lists what waits, money and the week when there are any", () => {
    const t = text(report({
      now: { ...none, cash: 450000, payments: 3 },
      week: { now: { ...none, visits: 900 }, before: { ...none, visits: 600 } },
      todo: { reports: 4, claims: 1, verifications: 0, topups: 0, waiting: 7, import_stopped: true },
    }));
    assert.match(t, /Tushum: <b>450 000 soʻm<\/b>, 3 ta/);
    assert.match(t, /4 ta shikoyat/);
    assert.match(t, /import qilinmadi/);
    assert.match(t, /7 ta ariza/);
    assert.doesNotMatch(t, /ishchi<\/a> tekshiruv/);
    assert.match(t, /Hafta yakuni[\s\S]*Tashrif: <b>900<\/b> ▲ oʻtgan haftadan 50% koʻp/);
  });

  it("offers one idea from the numbers", () => {
    assert.match(
      idea(report({ sources: [], gap: { trade: "Enaga", seekers: 15, open: 0 } })) ?? "",
      /15 kishi «Enaga».*bitta ham yoʻq/,
    );
    assert.equal(idea(report({ now: none, sources: [] })), null);
  });

  it("does not judge a day that is not over", () => {
    const t = text(report(), { today: true });
    assert.match(t, /hali tugamagan/);
    assert.doesNotMatch(t, /odatdagidan|Xayrli tong|💡/);
  });

  it("answers /hisobot only in an admin's chat", async () => {
    const calls: string[] = [];
    const supa = (chats: string[]) => ({
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push(`${fn} ${Object.values(args)[0]}`);
        return { data: fn === "daily_report_chats" ? chats : report(), error: null };
      },
    }) as never;
    const sent: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (_u: unknown, init: RequestInit) => {
      sent.push(String(init.body));
      return new Response('{"ok":true}');
    }) as typeof fetch;
    try {
      assert.equal(await onReportCommand(supa([]), "t", 5, ""), false);
      assert.equal(sent.length, 0);
      assert.deepEqual(calls, ["daily_report_chats 5"]);
      assert.equal(await onReportCommand(supa(["5"]), "t", 5, "bugun"), true);
      assert.equal(sent.length, 1);
      assert.match(sent[0], /hali tugamagan/);
    } finally {
      globalThis.fetch = real;
    }
  });
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  EXTRACTION_SYSTEM,
  extractionSchema,
  IMPORT_SYSTEM,
  importContent,
  importSchema,
  inlineHtmlToText,
  isRecent,
  modelFailure,
  pageToText,
  parseFeed,
  parseTelegramPage,
  readImportedVacancies,
  resolveSalaryPeriod,
  robotsAllows,
  settlePay,
  splitForReading,
  telegramChannelTitle,
  telegramPostNumbers,
  textHash,
  UZ_REGIONS,
  worthReading,
} from "../../functions/_shared/job-import.ts";

const TG_PAGE = `
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="ish_toshkent/41" data-view="x">
  <div class="tgme_widget_message_bubble">
    <div class="tgme_widget_message_text js-message_text" dir="auto"><b>KASSIR KERAK</b><br/>Korzinka, Chilonzor.<br/>Maosh: 5 mln so&#39;m<br/><a href="tel:+998901112233">+998 90 111 22 33</a></div>
    <div class="tgme_widget_message_footer"><a class="tgme_widget_message_date" href="https://t.me/ish_toshkent/41"><time datetime="2026-12-08T09:00:00+00:00" class="time">09:00</time></a></div>
  </div>
</div></div>
<div class="tgme_widget_message js-widget_message" data-post="ish_toshkent/42" data-view="y">
  <div class="tgme_widget_message_photo_wrap"></div>
  <div class="tgme_widget_message_footer"><time datetime="2026-12-08T10:00:00+00:00" class="time">10:00</time></div>
</div>
<div class="tgme_widget_message js-widget_message" data-post="other_channel/7">
  <div class="tgme_widget_message_text js-message_text">Forwarded from elsewhere</div>
</div>
<div class="tgme_widget_message js-widget_message" data-post="ish_toshkent/43">
  <div class="tgme_widget_message_text js-message_text" dir="auto">Водитель &amp; экспедитор нужен &#x1F69A;</div>
  <time datetime="2026-12-09T08:00:00+00:00"></time>
</div>`;

describe("telegram channel page", () => {
  const posts = parseTelegramPage(TG_PAGE, "Ish_Toshkent");

  it("reads text posts of this channel only, skipping media-only ones", () => {
    assert.deepEqual(posts.map((p) => p.externalId), ["41", "43"]);
  });

  it("keeps line breaks, decodes entities and links the post", () => {
    assert.equal(posts[0].text, "KASSIR KERAK\nKorzinka, Chilonzor.\nMaosh: 5 mln so'm\n+998 90 111 22 33");
    assert.equal(posts[0].url, "https://t.me/ish_toshkent/41");
    assert.equal(posts[0].postedAt, "2026-12-08T09:00:00+00:00");
    assert.equal(posts[1].text, "Водитель & экспедитор нужен 🚚");
  });
});

describe("telegram paging", () => {
  it("lists every post number of this channel, media-only ones included", () => {
    // 42 has no text, so it is not a post to read, but the page still starts
    // at 41: ?before=41 is the page before this one.
    assert.deepEqual(telegramPostNumbers(TG_PAGE, "ISH_toshkent"), [41, 42, 43]);
    assert.deepEqual(telegramPostNumbers("<html>no posts</html>", "ish_toshkent"), []);
  });

  it("reads the channel's own name from the page", () => {
    const head = `<meta property="og:title" content="Ish  Toshkent &amp; viloyat">`;
    assert.equal(telegramChannelTitle(head), "Ish Toshkent & viloyat");
    assert.equal(telegramChannelTitle("<html></html>"), null);
  });
});

describe("feeds", () => {
  it("reads RSS items with CDATA and encoded HTML", () => {
    const xml = `<?xml version="1.0"?><rss><channel><title>Jobs</title>
      <item><title><![CDATA[Omborchi]]></title><link>https://jobs.example.uz/v/1</link>
        <guid>job-1</guid><description>&lt;p&gt;Yunusobod, 6/1&lt;/p&gt;</description>
        <pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title>No id</title></item>
    </channel></rss>`;
    const items = parseFeed(xml);
    // The second item has neither guid nor link: nothing to key it by.
    assert.equal(items.length, 1);
    assert.deepEqual(items[0], {
      externalId: "job-1",
      url: "https://jobs.example.uz/v/1",
      text: "Omborchi\n\nYunusobod, 6/1",
      postedAt: "Tue, 08 Dec 2026 10:00:00 GMT",
    });
  });

  it("reads Atom entries", () => {
    const xml = `<feed><entry><title>Haydovchi</title><link href="https://x.uz/2"/>
      <id>tag:x.uz,2026:2</id><summary>C toifa</summary><updated>2026-12-08T10:00:00Z</updated></entry></feed>`;
    const [e] = parseFeed(xml);
    assert.equal(e.externalId, "tag:x.uz,2026:2");
    assert.equal(e.url, "https://x.uz/2");
    assert.equal(e.text, "Haydovchi\n\nC toifa");
  });
});

describe("web page text", () => {
  it("drops scripts and chrome and keeps absolute links", () => {
    const html = `<html><head><title>t</title></head><body><nav>Menu</nav>
      <script>var x = 1</script><h2>Sotuvchi</h2><a href="/vacancy/9">Batafsil</a>
      <footer>© site</footer></body></html>`;
    const text = pageToText(html, "https://jobs.example.uz/list?page=1");
    assert.ok(text.includes("Sotuvchi"));
    assert.ok(text.includes("Batafsil [https://jobs.example.uz/vacancy/9]"));
    assert.ok(!text.includes("Menu") && !text.includes("var x") && !text.includes("© site"));
  });

  it("inline html keeps paragraphs apart", () => {
    assert.equal(inlineHtmlToText("<p>a</p><p>b</p>"), "a\nb");
  });
});

describe("splitting a long page", () => {
  it("keeps a short page whole", () => {
    assert.deepEqual(splitForReading("Sotuvchi\n\nKassir"), ["Sotuvchi\n\nKassir"]);
    assert.deepEqual(splitForReading("  \n\n  "), []);
  });

  it("cuts between paragraphs and never above the limit", () => {
    const cards = Array.from({ length: 12 }, (_, i) => `Vakansiya ${i}\n` + "x".repeat(60));
    const pieces = splitForReading(cards.join("\n\n"), 200);
    assert.ok(pieces.length > 1);
    assert.ok(pieces.every((p) => p.length <= 200));
    // No card is cut in two, and none is lost.
    assert.equal(pieces.join("\n\n"), cards.join("\n\n"));
  });

  it("cuts an oversized paragraph by lines, then by length", () => {
    const pieces = splitForReading(["a".repeat(150), "b".repeat(150), "c".repeat(500)].join("\n"), 200);
    assert.ok(pieces.every((p) => p.length <= 200));
    assert.equal(pieces.join("").replace(/\n/g, "").length, 800);
  });
});

describe("a failed model call", () => {
  it("stops the run when the API refuses us", () => {
    for (const code of [401, 403, 429, 500, 529]) {
      assert.equal(modelFailure(new Error(`anthropic ${code}: {"error":"x"}`)), "stop");
    }
  });

  it("an account that cannot pay stops the run; no post is used up", () => {
    for (const message of [
      "Your credit balance is too low to access the Anthropic API.",
      "You have reached your specified API usage limits.",
      "This model requires 30-day data retention.",
    ]) {
      assert.equal(modelFailure(new Error(`anthropic 400: {"error":{"message":"${message}"}}`)), "stop");
    }
    assert.equal(modelFailure(new Error("anthropic 404: model not found")), "stop");
  });

  it("retries the post when only this call failed", () => {
    assert.equal(modelFailure(new Error("anthropic 400: bad request")), "retry");
    assert.equal(modelFailure(new Error("claude: max_tokens")), "retry");
    assert.equal(modelFailure(new DOMException("The signal has been aborted", "TimeoutError")), "retry");
  });
});

describe("robots.txt", () => {
  const robots = `User-agent: *\nDisallow: /private\nAllow: /private/jobs\n\nUser-agent: BadBot\nDisallow: /`;

  it("applies the * group with the longest rule winning", () => {
    assert.equal(robotsAllows(robots, "/vacancies"), true);
    assert.equal(robotsAllows(robots, "/private/x"), false);
    assert.equal(robotsAllows(robots, "/private/jobs/1"), true);
  });

  it("prefers a group naming our bot, and an empty file allows all", () => {
    assert.equal(robotsAllows("User-agent: YolllaBot\nDisallow: /\n\nUser-agent: *\nAllow: /", "/a"), false);
    assert.equal(robotsAllows("", "/anything"), true);
    assert.equal(robotsAllows("User-agent: *\nDisallow:", "/a"), true);
    assert.equal(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a.pdf"), false);
    assert.equal(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a.pdf.html"), true);
  });
});

describe("helpers", () => {
  it("hashes text ignoring case and spacing", () => {
    assert.equal(textHash("Kassir  kerak\n"), textHash("kassir kerak"));
    assert.notEqual(textHash("kassir"), textHash("sotuvchi"));
  });

  it("skips posts too short to be a vacancy", () => {
    assert.equal(worthReading("Salom!"), false);
    assert.equal(worthReading("Kassir kerak, Chilonzor, 5 mln, tel +998901112233"), true);
  });

  it("treats a post older than the window as stale", () => {
    const now = Date.parse("2026-12-09T00:00:00Z");
    assert.equal(isRecent("2026-12-08T00:00:00Z", now), true);
    assert.equal(isRecent("2026-12-01T00:00:00Z", now), false);
    assert.equal(isRecent(null, now), true);
  });
});

describe("extraction schema", () => {
  function assertStrict(schema: unknown, path = "$") {
    if (!schema || typeof schema !== "object") return;
    const s = schema as Record<string, unknown>;
    if (s.type === "object") {
      assert.equal(s.additionalProperties, false, `${path}: additionalProperties must be false`);
      assert.deepEqual(
        [...(s.required as string[])].sort(),
        Object.keys(s.properties as object).sort(),
        `${path}: every property required`,
      );
    }
    for (const v of Object.values(s)) {
      if (Array.isArray(v)) v.forEach((x, i) => assertStrict(x, `${path}[${i}]`));
      else if (v && typeof v === "object") {
        for (const [k, sub] of Object.entries(v)) assertStrict(sub, `${path}.${k}`);
      }
    }
  }

  it("is closed everywhere and lists the categories", () => {
    const schema = extractionSchema(["retail", "driver"]);
    assertStrict(schema);
    const item = (schema.properties as any).vacancies.items;
    assert.deepEqual(item.properties.category.anyOf[0].enum, ["retail", "driver"]);
    const none = extractionSchema([]) as any;
    assert.deepEqual(none.properties.vacancies.items.properties.category, { type: "null" });
  });

  it("names the same 14 regions as the web app and the database", () => {
    const web = readFileSync(new URL("../../../webapp/src/lib/uz-districts.ts", import.meta.url), "utf8");
    const keys = [...web.matchAll(/^ {2}(?:"([^"]+)"|([A-Za-z']+)): \[/gm)].map((m) => m[1] ?? m[2]);
    assert.deepEqual([...UZ_REGIONS], keys);
    const sql = readFileSync(new URL("../../migrations/0110_job_import.sql", import.meta.url), "utf8");
    for (const r of UZ_REGIONS) assert.ok(sql.includes(`'${r.replace("'", "''")}'`), `0110 lacks ${r}`);
  });
});

describe("daily rates on imported vacancies", () => {
  const pay = { title: "Kassir", salary_min: 150_000, salary_max: null, currency: "UZS", salary_period: "month" };

  it("distinguishes a quote's unit from payout frequency in the extraction instructions", () => {
    assert.match(EXTRACTION_SYSTEM, /kuniga 150 ming/);
    assert.match(EXTRACTION_SYSTEM, /в день/);
    assert.match(EXTRACTION_SYSTEM, /paid daily.*remains month/);
  });

  it("recovers explicitly priced daily rates from the original multilingual advert", () => {
    for (const text of [
      "Kassir kerak. Kuniga 150 ming soʻm", "KUNLIK ISH HAQI: 150 000 so’m",
      "Bir kunga 150 ming", "Maosh: 150 ming kunlik", "кунлик иш хаки 150 минг",
      "Kuniga 150 mingdan boshlanadi", "Kunlik: 150000", "150.000 so'm/kun", "КУНЛИК МАОШ — 150 минг сўм",
      "150 000 сўм кунига", "Оплата: 150 000 сум в день",
      "от 150 тыс. сум за день", "Дневная ставка: 150 000 сум",
      "Daily rate: 150,000 UZS", "UZS 150000 per day",
    ]) {
      for (const salary_period of [null, "month"]) {
        assert.equal(resolveSalaryPeriod(text, { ...pay, salary_period }), "day", text);
      }
    }
    for (const text of ["$20/day", "Daily wage: $20", "20 USD a day"]) {
      assert.equal(resolveSalaryPeriod(text, { ...pay, currency: "USD", salary_min: 20 }), "day", text);
    }
  });

  it("matches all extracted bounds of a range, preserving the actual amounts", () => {
    const range = { ...pay, salary_max: 200_000 };
    for (const text of ["Kuniga 150 mingdan 200 minggacha", "Kuniga 150–200 ming so'm", "150 000 — 200 000 сум в день", "150k to 200k UZS per day"]) {
      const result = readImportedVacancies(text, { is_vacancy: true, vacancies: [range] });
      assert.deepEqual(result.vacancies, [{ ...range, salary_period: "day" }], text);
      assert.equal(range.salary_period, "month");
    }
    assert.equal(resolveSalaryPeriod("Kuniga 150 ming", range), "month");
    assert.equal(resolveSalaryPeriod("150 000 сум в день", { ...range, salary_min: null }), "month");
  });

  it("never converts payout schedules, days worked, dates, bonuses or unqualified amounts", () => {
    for (const text of [
      "Oylik 150 000 so'm, toʻlov kunlik", "Kunlik to‘lov: 150 ming so'm oyiga",
      "Кунлик тўлов, ойлик 150 000 сўм", "150 000 сум в месяц, выплаты ежедневно",
      "Выплаты каждый день — 150000 в месяц", "150000 monthly, paid daily",
      "Daily pay: 150000 per shift", "150000 сум за смену, оплата в тот же день",
      "6 kunlik 150 000 soʻm", "150 000 soʻm kuniga 8 soat",
      "Kunlik 150000 so'm / oy", "Kuniga 150 000 soʻm/smena", "150 000 сум в день выплаты",
      "Kuniga 8 soat, ish haqi 150 ming", "Kunlik ish, 150 ming so‘m",
      "Kuniga 50 ming yoʻl puli. Maosh 150 ming", "Maosh 150 ming soʻm",
      "150 000 soʻm. Kuniga 2 marta ovqat", "150 000 soʻm. 150 000 soʻm/kun",
    ]) assert.equal(resolveSalaryPeriod(text, pay), "month", text);
    for (const [text, salary_min] of [
      ["kuniga 8 soat", 8], ["в день 6 заказов", 6], ["kunlik: 2026-06-20", 2026],
      ["kunlik: 12.05.2026", 12], ["Salary: $20", 20], ["20", 20],
      ["$20 per day", 20], ["kuniga 0", 0], ["kuniga 150 ming", null],
    ]) assert.equal(resolveSalaryPeriod(String(text), { ...pay, salary_min, salary_period: null }), null, String(text));
    for (const salary_period of ["day", "hour", "week", "year", "shift", "task"]) {
      assert.equal(resolveSalaryPeriod("Kuniga 150 ming", { ...pay, salary_period }), salary_period);
    }
  });

  it("does not bleed one role's rate into other vacancies or use rewritten descriptions", () => {
    const vacancies = [pay, { ...pay, title: "Haydovchi", salary_period: null }];
    const source = "Kassir: 150 ming kuniga. Haydovchi: 150 ming.";
    assert.deepEqual(readImportedVacancies(source, { is_vacancy: true, vacancies }).vacancies, vacancies);
    assert.deepEqual(readImportedVacancies(source, { is_vacancy: true, vacancies: [pay, {}] }).vacancies, [pay]);
    const one = { ...pay, description: "Kuniga 150 ming" };
    assert.deepEqual(readImportedVacancies("Kassir: 150 ming", { is_vacancy: true, vacancies: [one] }).vacancies, [one]);
  });
});

describe("a so'm figure too small to be a month's wage", () => {
  const v = (over: Record<string, unknown> = {}) => ({
    title: "Ofitsiant", description: "Ish vaqti 10:00-22:00. Maosh har 5 kunda beriladi.", requirements: null,
    salary_min: 180000, salary_max: null, salary_period: null, currency: "UZS", ...over,
  });
  const pay = (over: Record<string, unknown>, text = "") => {
    const [r] = settlePay(text, [v(over)]);
    return [r.salary_min, r.salary_max, r.salary_period];
  };

  it("is a day's pay", () => {
    assert.deepEqual(pay({}), [180000, null, "day"]);
    assert.deepEqual(pay({ salary_period: "month", salary_max: 250000 }), [180000, 250000, "day"]);
    assert.deepEqual(pay({ description: "Oylik 150 000 so'mdan boshlab" }), [180000, null, "day"]);
    assert.deepEqual(pay({}, "Maosh oyiga 2 marta beriladi"), [180000, null, "day"]);
    assert.deepEqual(pay({ title: "Yevro povar", salary_min: 300000 }), [300000, null, "day"]);
  });

  it("is in thousands when the advert says 120-180", () => {
    assert.deepEqual(pay({ salary_min: 120, salary_max: 180 }), [120000, 180000, "day"]);
    assert.deepEqual(pay({ salary_min: 190, salary_max: 210, salary_period: "shift" }), [190000, 210000, "shift"]);
  });

  it("is an unknown pay when the advert quotes it in euros or roubles", () => {
    const usd = (min: number | null, max: number | null, text: string) =>
      pay({ salary_min: min, salary_max: max, currency: "USD", salary_period: "month" }, text).slice(0, 2);
    for (const [min, max, text] of [
      [1300, 1300, "Oylik maosh 1 300 yevro (netto)"],
      [1400, 1500, "Boshlang\u2018ich oylik maosh 1400\u20131500 yevro."],
      [null, 3000, "Salary: up to \u20ac3,000 per month"],
      [null, 2250, "Salary offered: up to 2,250 EUR."],
      [200000, 280000, "Зарплата от 200 000 до 280 000 \u20bd за месяц"],
      [90000, null, "90 тыс. рублей в месяц"],
      [1500, 2000, "\u20ac1500 - \u20ac2000"],
      [1500, null, "1500 yevrodan"],
    ] as [number | null, number | null, string][]) assert.deepEqual(usd(min, max, text), [null, null], text);
    for (const [min, max, text] of [
      [1300, null, "Maosh $1300. Bonus 200 yevro"],
      [1500, null, "1500$ (yoki 1500 euro)"],
      [5000, null, "До $5000. Зарплата привязана к EUR"],
      [800, 1200, "EURO PRINT 800-1200 $"],
      [2200, null, "2200. US, Canada, UK and Europe preferred"],
    ] as [number | null, number | null, string][]) assert.deepEqual(usd(min, max, text), [min, max], text);
    assert.deepEqual(
      pay({ title: "Yevro povar", salary_min: 5000000, salary_period: "month" }, "Yevro 5 000 000 so\u2018m"),
      [5000000, null, "month"]);
  });

  it("is an unknown pay when it cannot be a day's", () => {
    const gone = (over: Record<string, unknown>, text = "") =>
      assert.deepEqual(pay(over, text).slice(0, 2), [null, null], JSON.stringify(over) + text);
    gone({ salary_min: 3600, salary_max: 8000 });
    gone({ salary_min: 600000 });
    gone({ salary_min: 150, salary_max: 9000, salary_period: "day" });
    gone({ title: "Rus tili ustozi", description: "Har bir o\u2018quvchiga 300 ming" });
    gone({ title: "SMM-menejer", description: "Masofaviy" });
    gone({ salary_min: null, salary_max: 300, description: "Salary: up to 300 EUR" });
    gone({}, "Oyiga 180 000 so'm");
  });

  it("leaves stated units, real monthly wages and dollars alone", () => {
    for (const over of [
      { salary_period: "task" }, { salary_period: "hour", salary_min: 20000 }, { salary_period: "week" },
      { salary_period: "day" }, { salary_period: "month", salary_min: 1000000 },
      { salary_period: "month", salary_min: null, salary_max: 5000000 },
      { currency: "USD", salary_min: 300 }, { salary_min: null },
    ]) assert.deepEqual(settlePay("", [v(over)]), [v(over)]);
  });

  it("reads each role of one advert on its own", () => {
    const roles = [v(), v({ title: "Menejer", salary_min: 6000000, salary_period: "month" })];
    assert.deepEqual(
      settlePay("Ofitsiant 180 ming. Menejer oyiga 6 mln", roles).map((r) => r.salary_period), ["day", "month"]);
  });
});

describe("the last day of dated work (0164)", () => {
  it("is asked for by the import and not by the employer bot", () => {
    const item = (schema: any) => schema.properties.vacancies.items;
    assert.ok(item(importSchema([])).required.includes("last_day"));
    assert.ok(item(importSchema([])).properties.last_day);
    assert.ok(!("last_day" in item(extractionSchema([])).properties));
    assert.match(IMPORT_SYSTEM, /last_day: YYYY-MM-DD/);
    assert.doesNotMatch(EXTRACTION_SYSTEM, /last_day/);
  });

  it("is counted from the day of posting in Tashkent", () => {
    // 21:30 UTC is already the next day there.
    assert.equal(importContent("Ertaga 2 ta ishchi kerak", "2026-12-23T21:30:00+00:00"),
      "Posted on 2026-12-24, Thursday.\n\nErtaga 2 ta ishchi kerak");
    for (const none of [null, undefined, "?"]) {
      assert.match(importContent("x", none, Date.UTC(2026, 11, 28, 10)), /^Posted on 2026-12-28, Monday\./);
    }
  });
});

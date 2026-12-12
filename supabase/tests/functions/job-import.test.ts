import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  extractionSchema,
  inlineHtmlToText,
  isRecent,
  modelFailure,
  pageToText,
  parseFeed,
  parseTelegramPage,
  robotsAllows,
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
    const sql = readFileSync(new URL("../../migrations/0109_job_import.sql", import.meta.url), "utf8");
    for (const r of UZ_REGIONS) assert.ok(sql.includes(`'${r.replace("'", "''")}'`), `0109 lacks ${r}`);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DIGEST_MAX_ITEMS,
  TELEGRAM_CAPTION_LIMIT,
  TELEGRAM_TEXT_LIMIT,
  channelSiteUrl,
  digestPost,
  jobPost,
  normalizeChannelLang,
  regionLabel,
  ruPlural,
  salaryLabel,
  type PostJob,
} from "../../functions/_shared/channel-post-text.ts";
import { channelsForJob, isMainChannel } from "../../functions/_shared/channel-routing.ts";
import { webhookNeedsSetting } from "../../functions/_shared/telegram-bot.ts";

const WEB = "https://yolla.example/";

const job = (over: Partial<PostJob> = {}): PostJob => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Omborchi",
  region: "Samarqand",
  district: "Urgut",
  salary_min: 3_000_000,
  salary_max: 5_000_000,
  currency: "UZS",
  company_name: "Baraka Savdo",
  ...over,
});

describe("channel post language", () => {
  it("defaults to Uzbek", () => {
    assert.equal(normalizeChannelLang("ru"), "ru");
    assert.equal(normalizeChannelLang("en"), "uz");
    assert.equal(normalizeChannelLang(null), "uz");
  });

  it("names regions in the channel's language", () => {
    assert.equal(regionLabel("Samarqand", "ru"), "Самарканд");
    assert.equal(regionLabel("Toshkent shahri", "ru"), "Ташкент");
    assert.equal(regionLabel("Farg'ona", "uz"), "Fargʻona");
    assert.equal(regionLabel("Farg'ona", "ru"), "Фергана");
    assert.equal(regionLabel(null, "ru"), "");
  });

  it("formats pay with grouped digits and the local unit", () => {
    assert.equal(salaryLabel(3_000_000, 5_000_000, "UZS", "uz"), "3 000 000 – 5 000 000 soʻm");
    assert.equal(salaryLabel(3_000_000, 5_000_000, "UZS", "ru"), "3 000 000 – 5 000 000 сум");
    assert.equal(salaryLabel(3_000_000, null, "UZS", "ru"), "от 3 000 000 сум");
    assert.equal(salaryLabel(null, 900, "USD", "uz"), "$900 gacha");
    assert.equal(salaryLabel(4_000_000, 4_000_000, "UZS", "uz"), "4 000 000 soʻm");
    assert.equal(salaryLabel(null, null, "UZS", "uz"), null);
  });

  it("labels non-monthly rates in single posts and digests in each channel language", () => {
    for (const [period, uz, ru] of [
      ["day", "kuniga", "в день"], ["hour", "soatiga", "в час"], ["shift", "smenasiga", "за смену"],
      ["week", "haftasiga", "в неделю"], ["task", "ish uchun", "за работу"], ["year", "yiliga", "в год"],
    ]) {
      const item = job({ salary_period: period, salary_min: 150_000, salary_max: 150_000 });
      for (const [lang, expected] of [["uz", "150 000 soʻm " + uz], ["ru", "150 000 сум " + ru]] as const) {
        assert.ok(jobPost(item, lang, WEB).text.includes(expected));
        assert.ok(digestPost([item], lang, WEB)!.text.includes(expected));
      }
    }
    for (const salary_period of ["month", null, "constructor", "<html>"]) {
      assert.deepEqual(jobPost(job({ salary_period }), "uz", WEB), jobPost(job(), "uz", WEB));
    }
    const noPay = job({ salary_period: "day", salary_min: null, salary_max: null });
    assert.doesNotMatch(jobPost(noPay, "uz", WEB).text, /kuniga|💰/);
    assert.doesNotMatch(digestPost([noPay], "ru", WEB)!.text, /в день/);
  });

  it("Russian plurals", () => {
    assert.equal(ruPlural(1, "a", "b", "c"), "a");
    assert.equal(ruPlural(3, "a", "b", "c"), "b");
    assert.equal(ruPlural(11, "a", "b", "c"), "c");
    assert.equal(ruPlural(22, "a", "b", "c"), "b");
    assert.equal(ruPlural(25, "a", "b", "c"), "c");
  });
});

describe("single vacancy post", () => {
  it("Uzbek post links to the Uzbek page", () => {
    const p = jobPost(job(), "uz", WEB);
    assert.match(p.text, /<b>Omborchi<\/b>/);
    assert.match(p.text, /🏢 Kompaniya: Baraka Savdo/);
    assert.match(p.text, /📍 Hudud: Samarqand, Urgut/);
    assert.match(p.text, /💰 Maosh: 3 000 000 – 5 000 000 soʻm/);
    assert.equal(p.keyboard[0][0].url, "https://yolla.example/uz/jobs/11111111-1111-4111-8111-111111111111?utm_source=telegram&utm_medium=channel");
    assert.equal(p.keyboard[0][0].text, "📲 Ariza qoldirish");
  });

  it("carries the vacancy's own card and the links under the main button", () => {
    const p = jobPost(job(), "uz", "https://www.yollla.uz");
    assert.equal(p.photo, "https://www.yollla.uz/uz/jobs/11111111-1111-4111-8111-111111111111/share/og");
    const utm = "?utm_source=telegram&utm_medium=channel";
    assert.deepEqual(p.keyboard.slice(1).flat().map((b) => [b.text, b.url]), [
      ["📢 Eʼlon joylash", `https://www.yollla.uz/uz/employer/jobs/new${utm}`],
      ["🗂 Kanallar toʻplami", `https://www.yollla.uz/uz/telegram${utm}`],
      ["💼 yollla.uz", `https://www.yollla.uz/uz${utm}`],
    ]);
    assert.match(p.text, />yollla\.uz<\/a>$/);
  });

  it("fits a photo caption however long the vacancy's words are", () => {
    const x = "Х".repeat(500);
    const p = jobPost(job({ title: x, company_name: x, district: x }), "ru", WEB);
    assert.ok(p.text.length <= TELEGRAM_CAPTION_LIMIT, String(p.text.length));
  });

  it("never links to the server's own address", () => {
    for (const raw of [undefined, null, "", " ", "https://yolla.oymoysklad.com", "https://yolla.oymoysklad.com/"]) {
      assert.equal(channelSiteUrl(raw), "https://www.yollla.uz");
    }
    assert.equal(channelSiteUrl("https://yollla.uz/"), "https://yollla.uz");
    assert.equal(channelSiteUrl("https://notoymoysklad.com"), "https://notoymoysklad.com");
  });

  it("Russian post speaks Russian and links to the Russian page", () => {
    const p = jobPost(job(), "ru", WEB);
    assert.match(p.text, /📍 Регион: Самарканд, Urgut/);
    assert.match(p.text, /сум/);
    assert.match(p.keyboard[0][0].url, /\/ru\/jobs\//);
    assert.equal(p.keyboard[0][0].text, "📲 Откликнуться");
  });

  it("escapes HTML a vacancy title or company could carry", () => {
    const p = jobPost(job({ title: "<b>x</b> & y", company_name: "A<script>" }), "uz", WEB);
    assert.ok(!p.text.includes("<script>"));
    assert.match(p.text, /&lt;b&gt;x&lt;\/b&gt; &amp; y/);
  });
});

describe("main channel digest", () => {
  it("nothing to post without vacancies", () => {
    assert.equal(digestPost([], "uz", WEB), null);
  });

  it("lists linked titles and counts the rest", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      job({ id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`, title: `Ish ${i}` }),
    );
    const d = digestPost(many, "uz", WEB, 42)!;
    assert.match(d.text, /42 ta yangi vakansiya/);
    assert.equal((d.text.match(/<a href=/g) ?? []).length, DIGEST_MAX_ITEMS);
    assert.match(d.text, /yana 27 ta vakansiya/);
    assert.equal(d.keyboard[0][0].url, "https://yolla.example/uz/jobs?utm_source=telegram&utm_medium=channel");
    assert.equal(d.photo, "https://yolla.example/uz/opengraph-image");
    assert.equal(d.keyboard.length, 3);
  });

  it("Russian digest", () => {
    const d = digestPost([job(), job({ id: "x2" })], "ru", WEB)!;
    assert.match(d.text, /2 новые вакансии/);
    assert.match(d.text, /Самарканд · 3 000 000 – 5 000 000 сум/);
    assert.equal(d.keyboard[0][0].text, "🔎 Все вакансии");
    assert.ok(!d.text.includes("ещё"));
  });

  it("stays under Telegram's limit with long titles", () => {
    const long = Array.from({ length: 15 }, (_, i) =>
      job({ id: `id-${i}`, title: "Х".repeat(400) }),
    );
    const d = digestPost(long, "ru", WEB)!;
    assert.ok(d.text.length <= TELEGRAM_TEXT_LIMIT);
  });
});

describe("channel routing since the digest", () => {
  it("the main channel is told apart and keeps its language", () => {
    const rows = [
      { chat_id: "@main", category_id: null, region: null, lang: "uz" },
      { chat_id: "@sam_ru", category_id: null, region: "Samarqand", lang: "ru" },
    ];
    const target = channelsForJob(rows, { category_id: null, region: "Samarqand" });
    assert.deepEqual(
      target.filter((c) => !isMainChannel(c)).map((c) => [c.chat_id, c.lang]),
      [["@sam_ru", "ru"]],
    );
  });
});

describe("webhook wiring", () => {
  const target = "https://api.example/functions/v1/telegram-webhook";
  const now = 1_800_000_000;

  it("sets it when missing, pointing elsewhere or missing an update type", () => {
    assert.equal(webhookNeedsSetting(null, target, now), true);
    assert.equal(webhookNeedsSetting({ url: "" }, target, now), true);
    assert.equal(webhookNeedsSetting({ url: "https://old/x" }, target, now), true);
    assert.equal(
      webhookNeedsSetting({ url: target, allowed_updates: ["message"] }, target, now),
      true,
    );
  });

  it("leaves a healthy webhook alone", () => {
    assert.equal(webhookNeedsSetting({ url: target }, target, now), false);
    assert.equal(
      webhookNeedsSetting(
        { url: target, allowed_updates: ["message", "callback_query", "my_chat_member"] },
        target,
        now,
      ),
      false,
    );
    // An old error, or one that is not ours to fix by re-setting.
    assert.equal(
      webhookNeedsSetting(
        { url: target, last_error_date: now - 3 * 3600, last_error_message: "401 Unauthorized" },
        target,
        now,
      ),
      false,
    );
    assert.equal(
      webhookNeedsSetting(
        { url: target, last_error_date: now - 60, last_error_message: "Connection timed out" },
        target,
        now,
      ),
      false,
    );
  });

  it("sets it again when our endpoint just refused Telegram (changed secret)", () => {
    assert.equal(
      webhookNeedsSetting(
        {
          url: target,
          last_error_date: now - 60,
          last_error_message: "Wrong response from the webhook: 401 Unauthorized",
        },
        target,
        now,
      ),
      true,
    );
  });
});

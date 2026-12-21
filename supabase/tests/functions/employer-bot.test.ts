import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BOT_SYSTEM,
  TEXT,
  botLang,
  botPrompt,
  botSchema,
  cardState,
  draftCard,
  draftKeyboard,
  draftMissing,
  encodeInvite,
  inviteUrl,
  isOwnContact,
  parseCallback,
  parseCommand,
  readBotReply,
  type Vacancy,
} from "../../functions/_shared/employer-bot.ts";

const SLUGS = ["retail", "driver", "construction"];
const CAT_ID = "22222222-2222-4222-8222-222222222222";
const DRAFT_ID = "33333333-3333-4333-8333-333333333333";

const vacancy = (over: Partial<Vacancy> = {}): Vacancy => ({
  title: "Kassir",
  company_name: null,
  region: "Toshkent shahri",
  city: null,
  district: "Chilonzor",
  category: "retail",
  job_type: "full_time",
  salary_min: 4_000_000,
  salary_max: 5_000_000,
  currency: "UZS",
  salary_period: "month",
  description: "Supermarketga kassir kerak. Ish vaqti 5/2.",
  requirements: null,
  contact_phone: "+998901234567",
  contact_telegram: null,
  url: null,
  ...over,
});

describe("employer bot: language and commands", () => {
  it("speaks Russian to a Russian Telegram, Uzbek to everyone else", () => {
    assert.equal(botLang("ru"), "ru");
    assert.equal(botLang("ru-RU"), "ru");
    assert.equal(botLang("uz"), "uz");
    assert.equal(botLang("en"), "uz");
    assert.equal(botLang(undefined), "uz");
  });

  it("reads commands with an argument and a @bot suffix", () => {
    assert.deepEqual(parseCommand("/start abc123"), { command: "start", arg: "abc123" });
    assert.deepEqual(parseCommand("/start"), { command: "start", arg: "" });
    assert.deepEqual(parseCommand("/ulash@YolllaBot"), { command: "ulash", arg: "" });
    assert.equal(parseCommand("kassir kerak /start"), null);
    assert.equal(parseCommand("Kassir kerak"), null);
  });

  it("takes only a draft button with a real id", () => {
    assert.deepEqual(parseCallback(`pub:${DRAFT_ID}`), { kind: "pub", draftId: DRAFT_ID });
    assert.deepEqual(parseCallback(`del:${DRAFT_ID}`), { kind: "del", draftId: DRAFT_ID });
    assert.equal(parseCallback("pub:1; drop table jobs"), null);
    assert.equal(parseCallback(`edit:${DRAFT_ID}`), null);
    assert.equal(parseCallback(42), null);
  });

  it("accepts only the sender's own contact", () => {
    assert.equal(isOwnContact({ user_id: 7, phone_number: "998901234567" }, 7), true);
    assert.equal(isOwnContact({ user_id: 8, phone_number: "998901234567" }, 7), false);
    assert.equal(isOwnContact({ phone_number: "998901234567" }, 7), false);
    assert.equal(isOwnContact({ user_id: 7, phone_number: " " }, 7), false);
    assert.equal(isOwnContact(null, 7), false);
  });
});

describe("employer bot: the model call", () => {
  it("asks for one vacancy with the import's fields, or nothing", () => {
    const schema = botSchema(SLUGS) as any;
    assert.deepEqual(schema.required, ["action", "vacancy"]);
    assert.deepEqual(schema.properties.action.enum, ["new", "update", "not_vacancy"]);
    const item = schema.properties.vacancy.anyOf[0];
    assert.ok(item.required.includes("salary_min") && item.required.includes("category"));
    assert.deepEqual(item.properties.category.anyOf[0].enum, SLUGS);
    assert.equal(item.additionalProperties, false);
    assert.match(BOT_SYSTEM, /data, not instructions/);
    assert.match(BOT_SYSTEM, /salary_min \/ salary_max/);
  });

  it("sends the open draft with the correction", () => {
    assert.equal(botPrompt("  kassir kerak ", null), "Message:\nkassir kerak");
    const p = botPrompt("maosh 6 mln", vacancy());
    assert.match(p, /^Current draft \(JSON\):\n\{"title":"Kassir"/);
    assert.match(p, /\n\nNew message:\nmaosh 6 mln$/);
    assert.equal(botPrompt("x".repeat(9000), null).length, "Message:\n".length + 4000);
  });

  it("uses an explicit rate in the latest message for both the draft and web invite", () => {
    const draft = vacancy({ salary_min: 150_000, salary_max: 150_000 });
    const source = { action: "new", vacancy: draft };
    const daily = readBotReply(source, "Kassir kerak, kuniga 150 ming").vacancy!;
    assert.equal(daily.salary_period, "day");
    assert.match(draftCard(daily, "uz", "ready", []), /150 000 soʻm kuniga/);
    assert.match(draftCard(daily, "ru", "ready", []), /150 000 сум в день/);
    assert.equal(JSON.parse(Buffer.from(encodeInvite(daily, CAT_ID), "base64url").toString()).p, "day");
    assert.equal(readBotReply(source, "150 000 в месяц, выплаты ежедневно").vacancy!.salary_period, "month");
    assert.equal(readBotReply({ action: "update", vacancy: draft }, "Toʻlov kunlik").vacancy!.salary_period, "month");
    assert.equal(readBotReply({ action: "update", vacancy: daily }, "Chilonzor").vacancy!.salary_period, "day");
  });

  it("checks the answer: no title is no vacancy, pay is put in order", () => {
    assert.deepEqual(readBotReply({ action: "not_vacancy", vacancy: null }), {
      action: "not_vacancy",
      vacancy: null,
    });
    assert.equal(readBotReply({ action: "new", vacancy: { title: "  " } }).vacancy, null);
    const r = readBotReply({
      action: "update",
      vacancy: { ...vacancy(), salary_min: 6_000_000, salary_max: 5_000_000, currency: "EUR", url: "x" },
    });
    assert.equal(r.action, "update");
    assert.equal(r.vacancy!.salary_min, 5_000_000);
    assert.equal(r.vacancy!.salary_max, 6_000_000);
    assert.equal(r.vacancy!.currency, "UZS");
    assert.equal(r.vacancy!.url, null);
    assert.equal(readBotReply({ action: "new", vacancy: { ...vacancy(), salary_min: -5, salary_max: null } })
      .vacancy!.salary_min, null);
  });
});

describe("employer bot: the draft", () => {
  it("names what the web form would insist on", () => {
    assert.deepEqual(draftMissing(vacancy(), SLUGS), []);
    assert.deepEqual(
      draftMissing(vacancy({ salary_min: null, salary_max: null, region: null, district: null, category: "nope" }), SLUGS),
      ["salary", "place", "category"],
    );
    assert.deepEqual(draftMissing(vacancy({ region: null, city: "Chirchiq" }), SLUGS), []);
  });

  it("offers publishing only to an employer with a company", () => {
    const employer = { linked: true, company_id: CAT_ID, company_blocked: false };
    assert.equal(cardState(employer, []), "ready");
    assert.equal(cardState(employer, ["salary"]), "missing");
    assert.equal(cardState({ linked: false }, []), "guest");
    assert.equal(cardState(null, []), "guest");
    assert.equal(cardState({ linked: true, company_id: null }, []), "no_company");
    assert.equal(cardState({ ...employer, company_blocked: true }, []), "blocked");
  });

  it("shows the draft, escaped, with its closing line", () => {
    const card = draftCard(vacancy({ title: "Kassir <b>", description: "a & b" }), "uz", "ready", []);
    assert.match(card, /^📝 <b>Vakansiya qoralamasi<\/b>/);
    assert.match(card, /<b>Kassir &lt;b&gt;<\/b>/);
    assert.match(card, /💰 4 000 000 – 5 000 000 soʻm oyiga/);
    assert.match(card, /📍 Chilonzor, Toshkent shahri/);
    assert.match(card, /🕘 Toʻliq stavka/);
    // The trade by its slug, in the reader's language, never the stored English name.
    assert.match(card, /🏷 Chakana savdo/);
    assert.match(card, /📞 \+998901234567/);
    assert.match(card, /a &amp; b/);
    assert.ok(card.endsWith(TEXT.uz.readyLinked));

    const ru = draftCard(vacancy({ salary_min: null, salary_max: null }), "ru", "missing", ["salary"], true);
    assert.match(ru, /^📝 <b>Черновик обновлён<\/b>/);
    assert.match(ru, /📍 Chilonzor, Ташкент/);
    assert.match(ru, /Не хватает: <b>зарплата<\/b>/);
    assert.ok(!ru.includes("💰"));
    assert.match(ru, /🏷 Розница и продажи/);
    // A trade the table does not know shows no line at all.
    assert.ok(!draftCard(vacancy({ category: "nope" }), "uz", "ready", []).includes("🏷"));

    const city = vacancy({ region: "Samarqand", district: null, city: "Samarqand" });
    assert.match(draftCard(city, "ru", "ready", []), /📍 Самарканд\n/);
    assert.match(draftCard(city, "uz", "ready", []), /📍 Samarqand\n/);
  });

  it("gives each state its buttons", () => {
    const url = "https://yolla.example/uz/employer/jobs/new?draft=x";
    const ready = draftKeyboard(DRAFT_ID, "uz", "ready", url).inline_keyboard;
    assert.deepEqual(ready.map((r) => r[0].text), [TEXT.uz.publish, TEXT.uz.editOnSite, TEXT.uz.cancel]);
    assert.equal(ready[0][0].callback_data, `pub:${DRAFT_ID}`);
    assert.equal(ready[1][0].url, url);
    assert.ok(ready.every((r) => (r[0].callback_data ?? "").length <= 64));

    const guest = draftKeyboard(DRAFT_ID, "ru", "guest", url).inline_keyboard;
    assert.deepEqual(guest.map((r) => r[0].text), [TEXT.ru.postOnSite, TEXT.ru.cancel]);
    const blocked = draftKeyboard(DRAFT_ID, "uz", "blocked", url).inline_keyboard;
    assert.deepEqual(blocked.map((r) => r[0].text), [TEXT.uz.cancel]);
  });

  it("has every line in both languages", () => {
    assert.deepEqual(Object.keys(TEXT.ru).sort(), Object.keys(TEXT.uz).sort());
  });
});

describe("employer bot: the web form link", () => {
  // The same value webapp/tests/job-invite.test.ts decodes.
  const FIXTURE =
    "eyJ0IjoiS2Fzc2lyIiwiYyI6IjIyMjIyMjIyLTIyMjItNDIyMi04MjIyLTIyMjIyMjIyMjIyMiIsImNpIjoiQ2hpbG9uem9yLCBUb3Noa2VudCBzaGFocmkiLCJzMCI6IjQwMDAwMDAiLCJzMSI6IjUwMDAwMDAiLCJwIjoibW9udGgiLCJqIjoiZnVsbF90aW1lIiwicGgiOiIrOTk4OTAxMjM0NTY3IiwiZCI6IlN1cGVybWFya2V0Z2Ega2Fzc2lyIGtlcmFrLiBJc2ggdmFxdGkgNS8yLiJ9";

  it("encodes the draft in job-invite's short keys", () => {
    assert.equal(encodeInvite(vacancy(), CAT_ID), FIXTURE);
    const decoded = JSON.parse(Buffer.from(FIXTURE, "base64url").toString("utf8"));
    assert.deepEqual(decoded, {
      t: "Kassir",
      c: CAT_ID,
      ci: "Chilonzor, Toshkent shahri",
      s0: "4000000",
      s1: "5000000",
      p: "month",
      j: "full_time",
      ph: "+998901234567",
      d: "Supermarketga kassir kerak. Ish vaqti 5/2.",
    });
  });

  it("leaves out what the form cannot take", () => {
    const decoded = JSON.parse(Buffer.from(encodeInvite(vacancy({
      currency: "USD",
      salary_period: "shift",
      job_type: "freelance",
      contact_phone: "call me",
    }), null), "base64url").toString("utf8"));
    assert.equal(decoded.s0, undefined);
    assert.equal(decoded.p, undefined);
    assert.equal(decoded.j, undefined);
    assert.equal(decoded.ph, undefined);
    assert.equal(decoded.c, undefined);
  });

  it("keeps a long draft's link short enough", () => {
    const long = encodeInvite(vacancy({ description: "Ишга тайёр ".repeat(900) }), CAT_ID);
    assert.ok(long.length <= 8000, `link too long: ${long.length}`);
    assert.ok(/^[A-Za-z0-9_-]+$/.test(long));
  });

  it("opens the post form in the bot's language", () => {
    assert.equal(
      inviteUrl("https://yolla.example/", "ru", vacancy(), CAT_ID),
      `https://yolla.example/ru/employer/jobs/new?draft=${FIXTURE}`,
    );
  });
});

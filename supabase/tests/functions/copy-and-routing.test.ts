import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { channelsForJob } from "../../functions/_shared/channel-routing.ts";
import {
  esc,
  notificationEmail,
} from "../../functions/_shared/email-templates.ts";
import {
  localizedNotificationText,
  normalizeLocale,
  screeningEvent,
  screeningPath,
  type Loc,
} from "../../functions/_shared/notification-text.ts";

const LOCS: Loc[] = ["uz", "ru", "en"];

describe("notification text", () => {
  it("falls back to Uzbek for unknown or missing locales", () => {
    assert.equal(normalizeLocale("ru-RU"), "ru");
    assert.equal(normalizeLocale("EN"), "en");
    assert.equal(normalizeLocale("de"), "uz");
    assert.equal(normalizeLocale(null), "uz");
  });

  it("new applicant: named, unnamed, and without a title", () => {
    const data = { applicant_name: "Aziz Karimov", job_title: "Omborchi" };
    for (const loc of LOCS) {
      const t = localizedNotificationText(loc, "new_applicant", "Yangi ariza", "stored", data);
      assert.ok(t.title.length > 0);
      assert.match(t.body, /Aziz Karimov/);
      assert.match(t.body, /Omborchi/);
      assert.doesNotMatch(t.body, /\{\w+\}/, "no unfilled placeholder");
      const unnamed = localizedNotificationText(loc, "new_applicant", "", "stored", {
        job_title: "Omborchi",
      });
      assert.match(unnamed.body, /Omborchi/);
      assert.doesNotMatch(unnamed.body, /\{\w+\}/);
    }
    // No title in the payload: the stored sentence, never an empty body.
    assert.equal(
      localizedNotificationText("ru", "new_applicant", "", "stored", {}).body,
      "stored",
    );
  });

  it("AI screening: the invitation and the strong result, in every language", () => {
    const invite = { event: "screening_invite", application_id: "a1", job_id: "j1", job_title: "Kassir" };
    const strong = { ...invite, event: "screening_strong", applicant_name: "Dilnoza" };
    for (const loc of LOCS) {
      const i = localizedNotificationText(loc, "system", "Saralash bosqichi", "stored", invite);
      assert.match(i.body, /Kassir/);
      assert.doesNotMatch(i.body, /\{\w+\}/);
      assert.notEqual(i.body, "stored");
      const plain = localizedNotificationText(loc, "system", "", "stored", { event: "screening_invite" });
      assert.ok(plain.body.length > 0 && plain.body !== "stored");
      const st = localizedNotificationText(loc, "system", "Kuchli nomzod", "stored", strong);
      assert.match(st.body, /Dilnoza/);
      assert.match(st.body, /Kassir/);
      assert.doesNotMatch(st.body, /\{\w+\}/);
      const unnamed = localizedNotificationText(loc, "system", "", "stored", { ...strong, applicant_name: null });
      assert.match(unnamed.body, /Kassir/);
      assert.doesNotMatch(unnamed.body, /\{\w+\}/);
    }
    // Uzbek is rebuilt too, so the title is the localized one, not the column.
    assert.equal(
      localizedNotificationText("ru", "system", "Saralash bosqichi", "x", invite).title,
      "Этап отбора",
    );
    // An admin broadcast (system without the event) passes through untouched.
    assert.deepEqual(
      localizedNotificationText("ru", "system", "Yangilik", "Matn", { email: true }),
      { title: "Yangilik", body: "Matn" },
    );
    // The event on another type means nothing.
    assert.equal(screeningEvent("application_update", invite), null);
    assert.equal(screeningEvent("system", {}), null);
    // The same paths the web client links to.
    assert.equal(screeningPath("invite", invite), "/account/applications/a1/screening");
    assert.equal(screeningPath("invite", {}), "/account/applications");
    assert.equal(screeningPath("strong", strong), "/employer/jobs/j1/screening/a1");
    assert.equal(screeningPath("strong", { job_id: "j1" }), "/employer/jobs/j1/screening");
    assert.equal(screeningPath("strong", {}), "/employer");
    assert.equal(screeningPath("invite", { application_id: "a/../b" }), "/account/applications/a%2F..%2Fb/screening");
  });

  it("a screening mail has its own subject and button", () => {
    const mail = notificationEmail(
      "uz",
      "application_update",
      {
        type: "system",
        title: "Saralash bosqichi",
        body: "stored",
        data: { event: "screening_invite", application_id: "a1", job_title: "Kassir" },
        url: "https://www.yollla.uz/uz/account/applications/a1/screening",
      },
      { site: "https://www.yollla.uz", unsubscribeUrl: "https://www.yollla.uz/uz/unsubscribe?t=abc" },
    );
    assert.equal(mail.subject, "Saralash bosqichi");
    assert.ok(mail.html.includes("Saralashni boshlash"));
    assert.ok(mail.html.includes("https://www.yollla.uz/uz/account/applications/a1/screening"));
    assert.ok(mail.html.includes("Kassir"));
  });

  it("application status: known statuses translated, unknown kept as stored", () => {
    for (const loc of LOCS) {
      const t = localizedNotificationText(loc, "application_update", "", "server text", {
        status: "hired",
      });
      assert.doesNotMatch(t.body, /\{\w+\}/);
      assert.notEqual(t.body, "server text");
    }
    assert.equal(
      localizedNotificationText("en", "application_update", "", "server text", {
        status: "something_new",
      }).body,
      "server text",
    );
  });

  it("a closed vacancy names it, in every language", () => {
    for (const loc of LOCS) {
      const t = localizedNotificationText(loc, "application_update", "", "Kassir", {
        event: "job_closed",
      });
      assert.match(t.body, /Kassir/);
    }
  });
});

describe("notification email", () => {
  it("escapes what users wrote and links to the deep link", () => {
    const evil = `<img src=x onerror="alert(1)">`;
    const mail = notificationEmail(
      "uz",
      "new_applicant",
      {
        type: "new_applicant",
        title: "Yangi ariza",
        body: "",
        data: { applicant_name: evil, job_title: "Omborchi" },
        url: "https://www.yollla.uz/uz/employer/jobs/1/applicants",
      },
      { site: "https://www.yollla.uz", unsubscribeUrl: "https://www.yollla.uz/uz/unsubscribe?t=abc" },
    );
    assert.ok(!mail.html.includes("<img src=x"), "raw HTML from a user reached the mail");
    assert.ok(mail.html.includes(esc(evil)));
    assert.ok(mail.html.includes("https://www.yollla.uz/uz/employer/jobs/1/applicants"));
    assert.ok(mail.subject.length > 0 && mail.text.length > 0);
  });

  it("never links to a non-http URL", () => {
    const mail = notificationEmail(
      "en",
      "message",
      { type: "message", title: "", body: "Hi", data: {}, url: "javascript:alert(1)" },
      { site: "https://www.yollla.uz" },
    );
    assert.ok(!mail.html.includes("javascript:"));
  });
});

describe("Telegram channel routing", () => {
  const rows = [
    { chat_id: "@main", category_id: null, region: null },
    { chat_id: "@ombor", category_id: "cat-ombor", region: null },
    { chat_id: "@ombor_sam", category_id: "cat-ombor", region: "Samarqand" },
    { chat_id: "@samarqand", category_id: null, region: "Samarqand" },
    { chat_id: "@toshkent", category_id: null, region: "Toshkent" },
  ];
  const ids = (job: { category_id: string | null; region: string | null }) =>
    channelsForJob(rows, job).map((c) => c.chat_id);

  it("main + exact trade/region pair + region", () => {
    assert.deepEqual(ids({ category_id: "cat-ombor", region: "Samarqand" }), [
      "@main",
      "@ombor_sam",
      "@samarqand",
    ]);
  });

  it("trade-wide channel when no pair exists for the region", () => {
    assert.deepEqual(ids({ category_id: "cat-ombor", region: "Toshkent" }), [
      "@main",
      "@ombor",
      "@toshkent",
    ]);
  });

  it("only the main channel for a vacancy with neither", () => {
    assert.deepEqual(ids({ category_id: null, region: null }), ["@main"]);
  });

  it("posts to a chat once even when it matches twice", () => {
    const dup = [...rows, { chat_id: "@main", category_id: null, region: "Samarqand" }];
    const out = channelsForJob(dup, { category_id: null, region: "Samarqand" }).map(
      (c) => c.chat_id,
    );
    assert.deepEqual(out, ["@main", "@samarqand"]);
  });
});

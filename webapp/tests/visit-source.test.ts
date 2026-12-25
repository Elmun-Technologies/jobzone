import { describe, expect, it } from "vitest";

import {
  classifySource,
  cleanTag,
  deviceOf,
  isRobot,
  pageKind,
  referrerHost,
  sourceLabel,
} from "@/lib/visits/source";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const from = (referrer: string, extra = {}) =>
  classifySource({ referrerHost: referrerHost(referrer), ...extra }).source;

describe("where a visit came from", () => {
  it("tells AI assistants from search engines", () => {
    expect(from("https://chatgpt.com/")).toBe("chatgpt");
    expect(classifySource({ utmSource: "chatgpt.com" })).toEqual({
      source: "chatgpt",
      group: "ai",
    });
    expect(from("https://www.perplexity.ai/search/x")).toBe("perplexity");
    expect(from("https://gemini.google.com/app")).toBe("gemini");
    expect(from("https://claude.ai/chat/1")).toBe("claude");
    expect(from("https://alice.yandex.ru/")).toBe("yandex_alice");
    expect(from("https://www.google.co.uz/")).toBe("google");
    expect(from("https://yandex.uz/search")).toBe("yandex");
    expect(from("https://ya.ru/")).toBe("yandex");
    expect(
      classifySource({
        utmCampaign: "google_jobs_apply",
        utmSource: "google_jobs_apply",
      }).source,
    ).toBe("google_jobs");
  });

  it("knows messengers, mail and social networks", () => {
    expect(from("https://t.me/yolla")).toBe("telegram");
    expect(from("android-app://org.telegram.messenger/")).toBe("telegram");
    expect(from("https://mail.google.com/")).toBe("email");
    expect(from("https://l.instagram.com/")).toBe("instagram");
    expect(from("https://lm.facebook.com/")).toBe("facebook");
    expect(from("https://x.com/a")).toBe("x_twitter");
    expect(sourceLabel("x_twitter")).toBe("X (Twitter)");
    expect(
      classifySource({ userAgent: `${IPHONE} Instagram 300.0` }).source,
    ).toBe("instagram");
  });

  it("lets a tag win over the referrer, and does not match look-alikes", () => {
    expect(from("https://www.google.com/", { utmSource: "telegram" })).toBe(
      "telegram",
    );
    expect(from("https://notchatgpt.com/")).toBe("referral");
    expect(from("https://google.evil-site.com/")).toBe("referral");
    expect(classifySource({ userAgent: IPHONE })).toEqual({
      source: "direct",
      group: "direct",
    });
  });

  it("stores only codes and pages the table accepts", () => {
    for (const host of [
      "https://x.com",
      "https://ok.ru",
      "https://vk.com",
      "https://abc.uz",
    ])
      expect(from(host)).toMatch(/^[a-z0-9_]{2,40}$/);
    const id = "11111111-1111-4111-8111-111111111111";
    expect(pageKind(`/uz/jobs/${id}`)).toEqual({ kind: "job", jobId: id });
    expect(pageKind("/ru")).toEqual({ kind: "home", jobId: null });
    expect(pageKind("/uz/companies/abc")?.kind).toBe("company");
    expect(pageKind("/uz/whatever")?.kind).toBe("other");
    expect(pageKind("/uz/admin/users")).toBeNull();
  });

  it("keeps nothing that could point at a person", () => {
    expect(cleanTag("ali@mail.uz")).toBeNull();
    expect(cleanTag("+998901234567")).toBeNull();
    expect(cleanTag("<script>")).toBeNull();
    expect(cleanTag("yozgi kampaniya")).toBe("yozgi kampaniya");
    expect(referrerHost("https://www.google.com/search?q=ali+valiyev")).toBe(
      "google.com",
    );
  });

  it("leaves robots out", () => {
    expect(isRobot(IPHONE)).toBe(false);
    for (const ua of [
      "",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
      "TelegramBot (like TwitterBot)",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0",
    ])
      expect(isRobot(ua), ua).toBe(true);
    expect(deviceOf(IPHONE)).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14; SM-X200) Safari")).toBe(
      "tablet",
    );
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(
      "desktop",
    );
  });
});

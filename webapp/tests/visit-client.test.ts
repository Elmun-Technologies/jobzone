// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const consent = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("@/lib/consent", () => ({
  readConsent: () => consent.value,
  analyticsAllowed: () =>
    consent.value === "granted" && navigator.doNotTrack !== "1",
}));

import {
  contactOf,
  flushVisit,
  resetVisit,
  startVisit,
  visitEvent,
  visitFromTrack,
  visitPage,
} from "@/lib/visits/client";

const JOB = "11111111-1111-4111-8111-111111111111";
let sent: Record<string, unknown>[];
let navigation: string;

function arrive(path: string, referrer = "") {
  resetVisit();
  history.replaceState(null, "", path);
  Object.defineProperty(document, "referrer", {
    value: referrer,
    configurable: true,
  });
  startVisit();
}
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  sent = [];
  navigation = "navigate";
  consent.value = "granted";
  sessionStorage.clear();
  document.documentElement.lang = "ru";
  vi.stubGlobal("fetch", (_: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return Promise.resolve();
  });
  vi.spyOn(performance, "getEntriesByType").mockImplementation(
    () => [{ type: navigation }] as unknown as PerformanceEntryList,
  );
  Object.defineProperty(navigator, "sendBeacon", {
    value: undefined,
    configurable: true,
  });
  Object.defineProperty(navigator, "doNotTrack", {
    value: null,
    configurable: true,
  });
});

describe("the visit counter", () => {
  it("reports the arrival without the address or the search text", async () => {
    arrive(
      `/ru/jobs/${JOB}?utm_source=chatgpt.com&q=ali`,
      "https://chatgpt.com/c/secret",
    );
    visitPage(location.pathname, true);
    visitEvent("phone_click", JOB);
    await settle();
    expect(sent[0]!.visit).toEqual({
      host: "chatgpt.com",
      source: "chatgpt.com",
      medium: null,
      campaign: null,
      page: "job",
      job: JOB,
      locale: "ru",
    });
    expect(sent.slice(1).map((e) => [e.k, e.j])).toEqual([
      ["job_open", JOB],
      ["phone_click", JOB],
    ]);
    expect(JSON.stringify(sent)).not.toMatch(/secret|ali/);
  });

  it("sends and stores nothing before consent, then remembers the source", async () => {
    consent.value = null;
    arrive("/uz", "https://chatgpt.com/");
    visitPage("/uz", true);
    visitEvent("search");
    flushVisit();
    await settle();
    expect(sent).toEqual([]);
    expect(sessionStorage.length).toBe(0);

    consent.value = "granted";
    flushVisit();
    await settle();
    expect((sent[0]!.visit as { host: string }).host).toBe("chatgpt.com");
    expect(sent[1]).toEqual({ v: sent[0]!.v, k: "search" });
    expect(sessionStorage.length).toBe(1);
  });

  it("drops everything on a refusal, and stays silent with Do Not Track", async () => {
    consent.value = null;
    arrive("/uz");
    consent.value = "denied";
    flushVisit();
    consent.value = "granted";
    visitEvent("search");
    await settle();
    expect(sent).toEqual([]);

    Object.defineProperty(navigator, "doNotTrack", {
      value: "1",
      configurable: true,
    });
    arrive("/uz");
    await settle();
    expect(sent).toEqual([]);
  });

  it("does not count a reload or the way back from a Google sign-in as a visit", () => {
    navigation = "reload";
    arrive("/uz", "https://chatgpt.com/");
    expect(sent).toEqual([]);

    navigation = "navigate";
    arrive("/uz", "https://chatgpt.com/");
    const visit = sent[0]!.v;
    arrive("/uz/account", "https://accounts.google.com/");
    expect(sent[1]).toEqual({ v: visit, k: "page" });
    // A new outside link is a new visit, even in the same tab.
    arrive("/uz", "https://www.google.com/");
    expect(sent[2]!.v).not.toBe(visit);
  });

  it("never counts the admin panel", () => {
    arrive("/uz/admin/users");
    visitPage("/uz/admin/users", true);
    expect(sent).toEqual([]);
  });

  it("turns the product's events and contact taps into visit events", async () => {
    arrive("/uz");
    visitFromTrack("job_apply_submit", { job_id: JOB });
    visitFromTrack("language_change", {});
    await settle();
    expect(sent.slice(1).map((e) => e.k)).toEqual(["application"]);

    document.body.innerHTML = `<a id="t" href="tel:+998"><b>x</b></a><a id="g" href="https://t.me/a">y</a>`;
    const path = `/uz/jobs/${JOB}`;
    expect(contactOf(document.querySelector("#t b"), path)).toEqual({
      kind: "phone_click",
      jobId: JOB,
    });
    expect(contactOf(document.querySelector("#g"), path)?.kind).toBe(
      "telegram_click",
    );
    expect(contactOf(document.querySelector("#g"), "/uz/telegram")).toBeNull();
  });
});

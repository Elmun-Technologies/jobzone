import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/indexnow-key.txt/route";
import { indexNowKey } from "@/lib/indexnow";
import {
  INDEXNOW_KEY_RE as EDGE_KEY_RE,
  INDEXNOW_KEY_PATH,
  indexNowPayload,
  submitIndexNow,
} from "../../supabase/functions/_shared/indexnow.ts";

const KEY = "a1b2c3d4-e5f6-7788-99aa-bbccddeeff00";

describe("indexNowKey (web)", () => {
  it("accepts IndexNow's format and trims", () => {
    expect(indexNowKey(KEY)).toBe(KEY);
    expect(indexNowKey(`  ${KEY}\n`)).toBe(KEY);
  });

  it("rejects missing, short, long and odd-character keys", () => {
    expect(indexNowKey(undefined)).toBeNull();
    expect(indexNowKey("")).toBeNull();
    expect(indexNowKey("short7")).toBeNull();
    expect(indexNowKey("x".repeat(129))).toBeNull();
    expect(indexNowKey("has space123")).toBeNull();
    expect(indexNowKey("under_score123")).toBeNull();
  });

  it("uses the same rule as the edge function", () => {
    expect(EDGE_KEY_RE.source).toBe(/^[A-Za-z0-9-]{8,128}$/.source);
  });
});

describe("/indexnow-key.txt", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("serves exactly the key as plain text", async () => {
    vi.stubEnv("INDEXNOW_KEY", KEY);
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(await res.text()).toBe(KEY);
  });

  it("404s while the key is unset or malformed", () => {
    vi.stubEnv("INDEXNOW_KEY", "");
    expect(GET().status).toBe(404);
    vi.stubEnv("INDEXNOW_KEY", "bad key");
    expect(GET().status).toBe(404);
  });

  it("is served at the path the edge function names", () => {
    expect(INDEXNOW_KEY_PATH).toBe("/indexnow-key.txt");
  });
});

describe("indexNowPayload (edge)", () => {
  it("lists the page once per locale and names the key file", () => {
    const p = indexNowPayload("https://www.yollla.uz/", KEY, ["/jobs/42"]);
    expect(p).toEqual({
      host: "www.yollla.uz",
      key: KEY,
      keyLocation: "https://www.yollla.uz/indexnow-key.txt",
      urlList: [
        "https://www.yollla.uz/uz/jobs/42",
        "https://www.yollla.uz/ru/jobs/42",
        "https://www.yollla.uz/en/jobs/42",
      ],
    });
  });

  it("adds the leading slash and drops duplicates", () => {
    const p = indexNowPayload("https://www.yollla.uz", KEY, ["jobs/1", "/jobs/1"]);
    expect(p?.urlList).toHaveLength(3);
  });

  it("skips without a valid key, an https site or any path", () => {
    expect(indexNowPayload("https://www.yollla.uz", undefined, ["/jobs/1"])).toBeNull();
    expect(indexNowPayload("https://www.yollla.uz", "bad key", ["/jobs/1"])).toBeNull();
    expect(indexNowPayload("http://localhost:3000", KEY, ["/jobs/1"])).toBeNull();
    expect(indexNowPayload("not a url", KEY, ["/jobs/1"])).toBeNull();
    expect(indexNowPayload("https://www.yollla.uz", KEY, [])).toBeNull();
  });
});

describe("submitIndexNow (edge)", () => {
  it("POSTs the payload as JSON and returns the status", async () => {
    const payload = indexNowPayload("https://www.yollla.uz", KEY, ["/jobs/7"])!;
    const fetchFn = vi.fn(async () => new Response(null, { status: 202 }));
    expect(await submitIndexNow(payload, fetchFn as unknown as typeof fetch)).toBe(202);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.indexnow.org/indexnow");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual(payload);
  });

  it("never throws when the request fails", async () => {
    const payload = indexNowPayload("https://www.yollla.uz", KEY, ["/jobs/7"])!;
    const fetchFn = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await submitIndexNow(payload, fetchFn as unknown as typeof fetch)).toBeNull();
  });
});

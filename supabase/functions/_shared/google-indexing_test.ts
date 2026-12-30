import {
  _resetIndexingTokenCache,
  GOOGLE_INDEXING_ENDPOINT,
  indexingLocales,
  indexingUrls,
  notifyGoogle,
  parseServiceAccount,
} from "./google-indexing.ts";

function assertEquals(actual: unknown, expected: unknown, msg = "") {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg} expected ${e}, got ${a}`);
}

async function testKey(): Promise<string> {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const der = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  );
  let bin = "";
  for (const b of der) bin += String.fromCharCode(b);
  return `-----BEGIN PRIVATE KEY-----\n${
    btoa(bin)
  }\n-----END PRIVATE KEY-----\n`;
}

Deno.test("locales default to uz and ru, and drop unknown names", () => {
  assertEquals(indexingLocales(undefined), ["uz", "ru"]);
  assertEquals(indexingLocales(""), ["uz", "ru"]);
  assertEquals(indexingLocales("en, UZ,xx,uz"), ["en", "uz"]);
});

Deno.test("urls need an https origin", () => {
  assertEquals(
    indexingUrls("https://www.yollla.uz/", "/jobs/1", ["uz", "ru"]),
    [
      "https://www.yollla.uz/uz/jobs/1",
      "https://www.yollla.uz/ru/jobs/1",
    ],
  );
  assertEquals(indexingUrls("http://localhost:3000", "jobs/1", ["uz"]), []);
  assertEquals(indexingUrls("not a url", "jobs/1", ["uz"]), []);
});

Deno.test("service account needs an e-mail and a key", () => {
  assertEquals(parseServiceAccount(undefined), null);
  assertEquals(parseServiceAccount("{"), null);
  assertEquals(parseServiceAccount('{"client_email":"a@b"}'), null);
  assertEquals(
    parseServiceAccount('{"client_email":"a@b","private_key":"k"}'),
    { client_email: "a@b", private_key: "k" },
  );
});

Deno.test("unconfigured sends nothing", async () => {
  let calls = 0;
  const f = (() => {
    calls++;
    return Promise.resolve(new Response("{}"));
  }) as typeof fetch;
  assertEquals(
    await notifyGoogle(["https://x.uz/uz/jobs/1"], "URL_UPDATED", null, f),
    "skipped",
  );
  assertEquals(calls, 0);
});

Deno.test("mints one token, publishes each url, stops at spent quota", async () => {
  _resetIndexingTokenCache();
  const sa = {
    client_email: "bot@p.iam.gserviceaccount.com",
    private_key: await testKey(),
  };
  const seen: { url: string; body: string; auth: string | null }[] = [];
  const statuses = [200, 429, 200];
  const f = ((input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    seen.push({
      url,
      body: String(init?.body ?? ""),
      auth: headers.get("authorization"),
    });
    if (url.includes("oauth2")) {
      return Promise.resolve(
        Response.json({ access_token: "tok", expires_in: 3600 }),
      );
    }
    return Promise.resolve(new Response("{}", { status: statuses.shift() }));
  }) as typeof fetch;
  const urls = [
    "https://x.uz/uz/jobs/1",
    "https://x.uz/ru/jobs/1",
    "https://x.uz/en/jobs/1",
  ];
  const out = await notifyGoogle(urls, "URL_UPDATED", sa, f);
  assertEquals(out, {
    "https://x.uz/uz/jobs/1": 200,
    "https://x.uz/ru/jobs/1": 429,
  });
  const token = seen.filter((s) => s.url.includes("oauth2"));
  assertEquals(token.length, 1);
  if (
    !token[0].body.includes(
      "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer",
    )
  ) {
    throw new Error("not a JWT bearer grant");
  }
  const publish = seen.filter((s) => s.url === GOOGLE_INDEXING_ENDPOINT);
  assertEquals(publish.map((p) => JSON.parse(p.body)), [
    { url: urls[0], type: "URL_UPDATED" },
    { url: urls[1], type: "URL_UPDATED" },
  ]);
  assertEquals(publish[0].auth, "Bearer tok");
});

Deno.test("a failed token mint is reported, not thrown", async () => {
  _resetIndexingTokenCache();
  const sa = { client_email: "x@y", private_key: await testKey() };
  const f =
    (() =>
      Promise.resolve(new Response("no", { status: 401 }))) as typeof fetch;
  assertEquals(
    await notifyGoogle(["https://x.uz/uz/jobs/1"], "URL_UPDATED", sa, f),
    "error",
  );
});

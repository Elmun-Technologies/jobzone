import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

const me = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/auth/user", () => ({ getCurrentUser: async () => me.user }));

import { POST } from "@/app/api/visit/route";

const V = "11111111-1111-4111-8111-111111111111";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";
let address = 0;

function send(
  body: unknown,
  headers: Record<string, string> = {},
  ip?: string,
) {
  return POST(
    new Request("https://www.yollla.uz/api/visit", {
      method: "POST",
      headers: {
        "user-agent": UA,
        "sec-fetch-site": "same-origin",
        "x-forwarded-for": ip ?? `10.0.0.${++address}`,
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }) as never,
  );
}

beforeEach(() => {
  rpc.mockClear();
  me.user = null;
});

describe("POST /api/visit", () => {
  it("classifies on the server and passes only checked values on", async () => {
    const res = await send({
      v: V,
      visit: {
        host: "chatgpt.com",
        source: "a@b.uz",
        campaign: "x".repeat(200),
        page: "hacked",
        job: "1",
        locale: "xx",
      },
    });
    expect(res.status).toBe(204);
    expect(rpc).toHaveBeenCalledWith("log_site_visit", {
      p_id: V,
      p_source: "chatgpt",
      p_group: "ai",
      p_host: "chatgpt.com",
      p_medium: null,
      p_campaign: "x".repeat(80),
      p_landing: "other",
      p_job: null,
      p_device: "desktop",
      p_locale: "uz",
    });
  });

  it("takes known events only", async () => {
    await send({ v: V, k: "job_open", j: V });
    expect(rpc).toHaveBeenCalledWith("log_site_event", {
      p_visit: V,
      p_kind: "job_open",
      p_job: V,
    });
    rpc.mockClear();
    await send({ v: V, k: "drop table" });
    await send({ v: "1", k: "search" });
    await send("not json");
    await send({ v: V, k: "search", pad: "x".repeat(3000) });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ignores robots, other sites and floods, answering the same", async () => {
    const event = { v: V, k: "search" };
    expect(
      (
        await send(event, {
          "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)",
        })
      ).status,
    ).toBe(204);
    await send(event, { "sec-fetch-site": "cross-site" });
    expect(rpc).not.toHaveBeenCalled();
    for (let i = 0; i < 120; i++) await send(event, {}, "10.9.9.9");
    expect(rpc).toHaveBeenCalledTimes(90);
  });

  it("remembers the source of an account only for a signed-in step", async () => {
    const source = () =>
      rpc.mock.calls.filter(
        (c) => (c as unknown[])[0] === "log_account_source",
      ) as unknown[][];
    await send({ v: V, k: "signup" });
    expect(source()).toHaveLength(0);
    me.user = { id: "u1" };
    await send({ v: V, k: "page" });
    expect(source()).toHaveLength(0);
    await send({ v: V, k: "signup" });
    expect(source()).toEqual([
      ["log_account_source", { p_visit: V, p_profile: "u1" }],
    ]);
  });
});

import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/middleware", () => ({
  default: () => () => NextResponse.next(),
}));
vi.mock("@/lib/supabase/middleware", () => ({
  updateSession: async (_: unknown, response: NextResponse) => ({
    response,
    user: null,
  }),
}));

import { proxy } from "@/proxy";

const visit = (host: string, path: string) =>
  proxy(new NextRequest(`http://${host}${path}`, { headers: { host } }));

describe("canonical host", () => {
  it("sends the bare domain to www, path and query kept", async () => {
    const res = await visit("yollla.uz", "/uz/ish/driver?utm_source=tg");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe(
      "https://www.yollla.uz/uz/ish/driver?utm_source=tg",
    );
  });

  it("leaves www, the server's own address and local dev alone", async () => {
    for (const host of [
      "www.yollla.uz",
      "yolla.oymoysklad.com",
      "localhost:3000",
    ]) {
      const res = await visit(host, "/uz/jobs");
      expect(res.headers.get("location")).toBeNull();
    }
  });
});

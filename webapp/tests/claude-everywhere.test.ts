import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  user: { id: "employer" } as { id: string } | null,
}));

vi.mock("@/lib/server-integrations", () => ({
  serverIntegrationSecret: async () => null,
}));
vi.mock("@/lib/data/supabase-env", () => ({ hasSupabase: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: mocks.user } }) },
    functions: { invoke: mocks.invoke },
  }),
}));

import { generateJobContent } from "@/lib/actions/ai-content";
import { importRefusal } from "@/lib/admin/import-refusal";

const input = { title: "Kassir", notes: "6/1, 4 mln", locale: "uz" };

describe("Fill with AI", () => {
  beforeEach(() => {
    mocks.user = { id: "employer" };
    mocks.invoke.mockReset().mockResolvedValue({
      data: { source: "claude", description: "Kassa ishi", requirements: "a" },
      error: null,
    });
  });
  afterEach(() => vi.clearAllMocks());

  it("a signed-in employer gets Claude's text, notes included", async () => {
    const r = await generateJobContent(input);
    expect(r).toMatchObject({ source: "claude", description: "Kassa ishi" });
    expect(mocks.invoke.mock.calls[0]).toMatchObject([
      "generate-job-content",
      { body: { action: "draft", title: "Kassir", notes: "6/1, 4 mln" } },
    ]);
  });

  it("a guest never spends the paid key", async () => {
    mocks.user = null;
    expect((await generateJobContent(input)).source).toBe("template");
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("falls back to the employer's own language when Claude did not write", async () => {
    mocks.invoke.mockResolvedValue({
      data: { source: "template", description: "We're hiring" },
      error: null,
    });
    const r = await generateJobContent(input);
    expect(r.source).toBe("template");
    expect(r.description).toContain("xodim izlaymiz");
  });
});

describe("why the import stands still", () => {
  it("names what the admin can fix", () => {
    const body = (m: string) => `{"error":{"message":"${m}"}}`;
    expect(
      importRefusal(`anthropic 400: ${body("Your credit balance is too low")}`),
    ).toBe("no_credit");
    expect(
      importRefusal(`anthropic 400: ${body("specified API usage limits")}`),
    ).toBe("no_credit");
    expect(importRefusal("anthropic 401: x")).toBe("invalid_key");
    expect(importRefusal("anthropic 404: model")).toBe("no_access");
    expect(importRefusal("anthropic 529: overloaded")).toBe("busy");
  });

  it("says nothing about a post's own trouble", () => {
    expect(importRefusal("anthropic 400: prompt is too long")).toBeNull();
    expect(importRefusal("claude: max_tokens")).toBeNull();
    expect(importRefusal(null)).toBeNull();
  });
});

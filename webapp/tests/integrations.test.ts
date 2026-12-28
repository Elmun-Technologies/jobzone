import { describe, expect, it } from "vitest";

import {
  asCheckCode,
  CLAUDE_MODELS,
  costPer1000Posts,
  DEFAULT_CLAUDE_MODEL,
  INTEGRATION_CATALOG,
  INTEGRATION_GROUPS,
  INTEGRATION_NAMES,
  integrationState,
  isCheckable,
  isClaudeModel,
  isIntegrationName,
  keyFormatProblem,
  safeBotUsername,
} from "@/lib/admin/integrations";
import { adminStrings } from "@/lib/admin/strings";
import { PUBLIC_INTEGRATION_NAMES } from "@/lib/site-config";

describe("integration keys in the admin panel", () => {
  it("knows its keys", () => {
    expect(isIntegrationName("anthropic_api_key")).toBe(true);
    expect(isIntegrationName("telegram_bot_token")).toBe(true);
    expect(isIntegrationName("stripe_key")).toBe(false);
    expect(isIntegrationName(undefined)).toBe(false);
  });

  it("accepts a Claude key and a bot token, pasted with spaces around", () => {
    expect(
      keyFormatProblem(
        "anthropic_api_key",
        "  sk-ant-api03-AbCdEf0123456789_-xyz  ",
      ),
    ).toBeNull();
    expect(
      keyFormatProblem(
        "telegram_bot_token",
        "7123456789:AAEhBP0av18TQ4kQ9cQyVvXp2mWd3uZ1abc\n",
      ),
    ).toBeNull();
  });

  it("refuses what cannot be the key", () => {
    expect(keyFormatProblem("anthropic_api_key", "   ")).toBe("empty");
    // The wrong field, a bot's name, a sentence, two keys at once, a stub.
    expect(
      keyFormatProblem(
        "anthropic_api_key",
        "7123456789:AAEhBP0av18TQ4kQ9cQyVvXp2mWd3uZ1abc",
      ),
    ).toBe("format");
    expect(
      keyFormatProblem(
        "telegram_bot_token",
        "sk-ant-api03-AbCdEf0123456789_-xyz",
      ),
    ).toBe("format");
    expect(keyFormatProblem("telegram_bot_token", "@yolla_ish_bot")).toBe(
      "format",
    );
    expect(
      keyFormatProblem(
        "anthropic_api_key",
        "mana kalit: sk-ant-api03-AbCdEf0123456789",
      ),
    ).toBe("format");
    expect(
      keyFormatProblem(
        "anthropic_api_key",
        "sk-ant-api03-AbCdEf0123456789xx sk-ant-api03-AbCdEf0123456789yy",
      ),
    ).toBe("format");
    expect(keyFormatProblem("anthropic_api_key", "sk-ant-short")).toBe(
      "format",
    );
    expect(keyFormatProblem("telegram_bot_token", "123:abc")).toBe("format");
  });

  it("reads the edge function's check code and the bot name defensively", () => {
    expect(asCheckCode("ok")).toBe("ok");
    expect(asCheckCode("no_credit")).toBe("no_credit");
    expect(asCheckCode("<script>")).toBeNull();
    expect(asCheckCode(undefined)).toBeNull();
    expect(safeBotUsername("@yolla_ish_bot")).toBe("@yolla_ish_bot");
    expect(safeBotUsername("@a b")).toBeNull();
    expect(safeBotUsername("javascript:alert(1)")).toBeNull();
    expect(safeBotUsername(undefined)).toBeNull();
  });

  it("says where the key in use comes from", () => {
    expect(integrationState(true, "panel")).toBe("panel");
    // A saved row decides even when the edge function could not be asked.
    expect(integrationState(true, undefined)).toBe("panel");
    expect(integrationState(false, "env")).toBe("env");
    expect(integrationState(false, null)).toBe("none");
    expect(integrationState(false, undefined)).toBe("none");
  });
});

describe("the integration catalog (0127)", () => {
  it("lists the same thirteen integrations as integration_catalog(), with the same kinds", () => {
    expect([...INTEGRATION_NAMES].sort()).toEqual(
      [
        "anthropic_api_key",
        "bing_verification",
        "glm_api_key",
        "google_analytics_id",
        "google_site_verification",
        "meta_pixel_id",
        "resend_api_key",
        "telegram_bot_token",
        "telegram_gateway_token",
        "yandex_geocoder_key",
        "yandex_maps_key",
        "yandex_metrika_id",
        "yandex_verification",
      ].sort(),
    );
    expect(
      INTEGRATION_CATALOG.filter((e) => e.kind === "public")
        .map((e) => e.name)
        .sort(),
    ).toEqual([...PUBLIC_INTEGRATION_NAMES].sort());
    for (const e of INTEGRATION_CATALOG) {
      expect(INTEGRATION_GROUPS).toContain(e.group);
      expect(e.envName).toMatch(/^[A-Z_]+$/);
      // Every entry has its copy on the page.
      expect(adminStrings.integrations.items[e.name].title).toBeTruthy();
    }
    for (const g of INTEGRATION_GROUPS) {
      expect(adminStrings.integrations.groups[g].title).toBeTruthy();
    }
  });

  it("offers a live check only for the Claude key and the bot token", () => {
    expect(INTEGRATION_NAMES.filter((n) => isCheckable(n))).toEqual([
      "anthropic_api_key",
      "telegram_bot_token",
    ]);
  });

  it("checks each public value by its own rule", () => {
    expect(keyFormatProblem("yandex_metrika_id", " 98765432 ")).toBeNull();
    expect(keyFormatProblem("yandex_metrika_id", "ym-98765432")).toBe("format");
    expect(keyFormatProblem("google_analytics_id", "G-ABCD1234XY")).toBeNull();
    expect(keyFormatProblem("google_analytics_id", "UA-1234-1")).toBe("format");
    expect(keyFormatProblem("meta_pixel_id", "123456789012345")).toBeNull();
    expect(keyFormatProblem("meta_pixel_id", "12345")).toBe("format");
    expect(
      keyFormatProblem(
        "yandex_maps_key",
        "0a1b2c3d-4e5f-6789-abcd-ef0123456789",
      ),
    ).toBeNull();
    expect(keyFormatProblem("yandex_maps_key", "short")).toBe("format");
    expect(
      keyFormatProblem("google_site_verification", "AbC-dEf_123456789"),
    ).toBeNull();
    // A whole meta tag pasted instead of its content.
    expect(
      keyFormatProblem(
        "google_site_verification",
        '<meta name="google-site-verification" content="abc123" />',
      ),
    ).toBe("format");
    expect(keyFormatProblem("bing_verification", "")).toBe("empty");
  });

  it("checks the other secrets as one long token", () => {
    expect(
      keyFormatProblem("resend_api_key", "re_0123456789abcdefghijklmnop"),
    ).toBeNull();
    expect(
      keyFormatProblem("glm_api_key", "0123456789abcdef0123.ABCDEFGHIJ"),
    ).toBeNull();
    expect(keyFormatProblem("glm_api_key", "short")).toBe("format");
    expect(
      keyFormatProblem("telegram_gateway_token", "AAAAAAAAAA BBBBBBBBBBBBBBBB"),
    ).toBe("format");
  });
});

describe("the Claude model choice", () => {
  it("offers the models the database accepts, the newest Opus first and by default", () => {
    expect(CLAUDE_MODELS.map((m) => m.id)).toEqual([
      "claude-opus-5-6",
      "claude-sonnet-5-6",
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
    ]);
    expect(DEFAULT_CLAUDE_MODEL).toEqual({
      agents: "claude-opus-5-6",
      import: "claude-haiku-5-5",
    });
    expect(isClaudeModel("claude-haiku-5-5")).toBe(true);
    expect(isClaudeModel("claude-opus-5")).toBe(false);
    expect(isClaudeModel(undefined)).toBe(false);
  });

  it("puts a comparable price on 1 000 posts", () => {
    expect(costPer1000Posts("claude-opus-5-6")).toBe(20);
    expect(costPer1000Posts("claude-sonnet-5-6")).toBe(10);
    expect(costPer1000Posts("claude-haiku-5-5")).toBe(0.5);
  });
});

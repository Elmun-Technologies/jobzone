import { describe, expect, it } from "vitest";

import {
  asCheckCode,
  CLAUDE_MODELS,
  costPer1000Posts,
  DEFAULT_CLAUDE_MODEL,
  integrationState,
  isClaudeModel,
  isIntegrationName,
  keyFormatProblem,
  safeBotUsername,
} from "@/lib/admin/integrations";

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

describe("the Claude model choice", () => {
  it("offers the three models the database accepts, Opus first and by default", () => {
    expect(CLAUDE_MODELS.map((m) => m.id)).toEqual([
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
    ]);
    expect(DEFAULT_CLAUDE_MODEL).toBe("claude-opus-5-5");
    expect(isClaudeModel("claude-haiku-5-5")).toBe(true);
    expect(isClaudeModel("claude-opus-5")).toBe(false);
    expect(isClaudeModel(undefined)).toBe(false);
  });

  it("puts a comparable price on 1 000 posts", () => {
    expect(costPer1000Posts("claude-opus-5-5")).toBe(20);
    expect(costPer1000Posts("claude-sonnet-5-5")).toBe(10);
    expect(costPer1000Posts("claude-haiku-5-5")).toBe(0.5);
  });
});

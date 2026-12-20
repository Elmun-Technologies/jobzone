import { describe, expect, it } from "vitest";

import { ALL_AUTH_PROVIDERS, parseAuthSettings } from "@/lib/auth-providers";

describe("parseAuthSettings", () => {
  it("reads the switches the auth server reports", () => {
    expect(
      parseAuthSettings({
        external: { email: true, google: false, phone: false },
      }),
    ).toEqual({ email: true, google: false, phone: false });
  });

  it("keeps a method whose switch is missing", () => {
    expect(parseAuthSettings({ external: { google: false } })).toEqual({
      email: true,
      google: false,
      phone: true,
    });
  });

  it("shows everything when the answer is not the settings shape", () => {
    expect(parseAuthSettings(null)).toEqual(ALL_AUTH_PROVIDERS);
    expect(parseAuthSettings({ msg: "Unauthorized" })).toEqual(
      ALL_AUTH_PROVIDERS,
    );
  });

  it("never leaves a page with no way in", () => {
    expect(
      parseAuthSettings({
        external: { email: false, google: false, phone: false },
      }),
    ).toEqual(ALL_AUTH_PROVIDERS);
  });
});

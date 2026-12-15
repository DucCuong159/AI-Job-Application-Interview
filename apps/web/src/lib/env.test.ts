import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const VALID_BASE = {
  JWT_ACCESS_SECRET: "access_secret_key_that_is_over_32_characters",
  API_INTERNAL_URL: "http://localhost:4000",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000"
};

describe("parseEnv (apps/web BFF)", () => {
  it("parses valid web env configuration with defaults", () => {
    const parsed = parseEnv({
      JWT_ACCESS_SECRET: VALID_BASE.JWT_ACCESS_SECRET
    });
    expect(parsed.API_INTERNAL_URL).toBe("http://localhost:4000");
    expect(parsed.NEXT_PUBLIC_APP_URL).toBe("http://localhost:3000");
  });

  it("rejects short JWT_ACCESS_SECRET", () => {
    expect(() =>
      parseEnv({
        ...VALID_BASE,
        JWT_ACCESS_SECRET: "too-short"
      })
    ).toThrow(/JWT_ACCESS_SECRET/i);
  });

  it("rejects invalid API_INTERNAL_URL", () => {
    expect(() =>
      parseEnv({
        ...VALID_BASE,
        API_INTERNAL_URL: "not-a-url"
      })
    ).toThrow(/API_INTERNAL_URL/i);
  });
});

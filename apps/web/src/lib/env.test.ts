import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const VALID_BASE = {
  DATABASE_URL: "postgresql://career_os:secret@localhost:5432/career_os",
  JWT_ACCESS_SECRET: "access_secret_key_that_is_over_32_characters",
  JWT_REFRESH_SECRET: "refresh_secret_key_that_is_over_32_characters",
  AI_PROVIDER_MODE: "mock",
  GEMINI_API_KEY: "",
  GEMINI_MODEL: "gemini-2.5-flash",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000"
};

describe("parseEnv", () => {
  it("parses valid mock configuration without requiring GEMINI_API_KEY", () => {
    const parsed = parseEnv(VALID_BASE);
    expect(parsed.AI_PROVIDER_MODE).toBe("mock");
    expect(parsed.GEMINI_MODEL).toBe("gemini-2.5-flash");
  });

  it("requires GEMINI_API_KEY when AI_PROVIDER_MODE is gemini", () => {
    expect(() =>
      parseEnv({
        ...VALID_BASE,
        AI_PROVIDER_MODE: "gemini",
        GEMINI_API_KEY: ""
      })
    ).toThrow(/GEMINI_API_KEY/i);
  });

  it("rejects short JWT secrets and identical access/refresh secrets", () => {
    expect(() =>
      parseEnv({
        ...VALID_BASE,
        JWT_ACCESS_SECRET: "too_short"
      })
    ).toThrow();

    expect(() =>
      parseEnv({
        ...VALID_BASE,
        JWT_ACCESS_SECRET: "identical_secret_value_over_32_characters_long",
        JWT_REFRESH_SECRET: "identical_secret_value_over_32_characters_long"
      })
    ).toThrow(/distinct/i);
  });

  it("rejects missing DATABASE_URL", () => {
    expect(() =>
      parseEnv({
        ...VALID_BASE,
        DATABASE_URL: ""
      })
    ).toThrow();
  });
});


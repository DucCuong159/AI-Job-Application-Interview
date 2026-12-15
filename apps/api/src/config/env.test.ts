import { describe, expect, it } from "vitest";
import { parseApiEnv } from "./env";

const VALID_BASE = {
  DATABASE_URL: "postgresql://career_os:secret@localhost:5432/career_os",
  REDIS_URL: "redis://localhost:6379",
  JWT_ACCESS_SECRET: "access_secret_key_that_is_over_32_characters",
  JWT_REFRESH_SECRET: "refresh_secret_key_that_is_over_32_characters",
  AI_PROVIDER_MODE: "mock",
  GEMINI_API_KEY: "",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
};

describe("parseApiEnv", () => {
  it("parses valid mock configuration with defaults", () => {
    const parsed = parseApiEnv(VALID_BASE);
    expect(parsed.API_PORT).toBe(4000);
    expect(parsed.REDIS_URL).toBe("redis://localhost:6379");
    expect(parsed.AI_PROVIDER_MODE).toBe("mock");
    expect(parsed.GEMINI_MODEL).toBe("gemini-4-hydrogen");
    expect(parsed.AI_REQUEST_TIMEOUT_MS).toBe(60_000);
  });

  it("requires GEMINI_API_KEY when AI_PROVIDER_MODE is gemini", () => {
    expect(() =>
      parseApiEnv({
        ...VALID_BASE,
        AI_PROVIDER_MODE: "gemini",
        GEMINI_API_KEY: "",
      }),
    ).toThrow(/GEMINI_API_KEY/i);
  });

  it("rejects identical access and refresh secrets", () => {
    expect(() =>
      parseApiEnv({
        ...VALID_BASE,
        JWT_REFRESH_SECRET: VALID_BASE.JWT_ACCESS_SECRET,
      }),
    ).toThrow(/distinct/i);
  });
});

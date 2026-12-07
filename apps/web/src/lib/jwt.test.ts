import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken
} from "./jwt";

const ACCESS_SECRET = "access_secret_key_for_unit_tests_32chars_min";
const REFRESH_SECRET = "refresh_secret_key_for_unit_tests_32chars_min";

describe("jwt helpers (jose)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("signs and verifies a 15-minute access token", async () => {
    const token = await signAccessToken(
      { userId: "user_1", email: "linh@example.com", name: "Linh Nguyen" },
      ACCESS_SECRET
    );

    const payload = await verifyAccessToken(token, ACCESS_SECRET);
    expect(payload.sub).toBe("user_1");
    expect(payload.email).toBe("linh@example.com");
    expect(payload.name).toBe("Linh Nguyen");
    expect(payload.typ).toBe("access");
    expect(payload.exp - payload.iat).toBe(15 * 60);
  });

  it("signs and verifies a 7-day refresh token with jti", async () => {
    const token = await signRefreshToken(
      { userId: "user_1", tokenId: "rt_123" },
      REFRESH_SECRET
    );

    const payload = await verifyRefreshToken(token, REFRESH_SECRET);
    expect(payload.sub).toBe("user_1");
    expect(payload.jti).toBe("rt_123");
    expect(payload.typ).toBe("refresh");
    expect(payload.exp - payload.iat).toBe(7 * 24 * 60 * 60);
  });

  it("rejects expired access and refresh tokens", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    const accessToken = await signAccessToken(
      { userId: "user_1", email: "linh@example.com", name: "Linh" },
      ACCESS_SECRET
    );
    const refreshToken = await signRefreshToken(
      { userId: "user_1", tokenId: "rt_123" },
      REFRESH_SECRET
    );

    // Advance past 15m: access token expires while refresh token remains valid
    vi.advanceTimersByTime(16 * 60 * 1000);
    await expect(verifyAccessToken(accessToken, ACCESS_SECRET)).rejects.toThrow();
    await expect(verifyRefreshToken(refreshToken, REFRESH_SECRET)).resolves.toMatchObject({
      sub: "user_1"
    });

    // Advance past 7d: refresh token expires too
    vi.advanceTimersByTime(7 * 24 * 60 * 60 * 1000);
    await expect(verifyRefreshToken(refreshToken, REFRESH_SECRET)).rejects.toThrow();
  });

  it("rejects cross-token verification even if secrets were misused", async () => {
    const accessToken = await signAccessToken(
      { userId: "user_1", email: "linh@example.com", name: "Linh" },
      ACCESS_SECRET
    );
    const refreshToken = await signRefreshToken(
      { userId: "user_1", tokenId: "rt_123" },
      REFRESH_SECRET
    );

    await expect(verifyRefreshToken(accessToken, ACCESS_SECRET)).rejects.toThrow();
    await expect(verifyAccessToken(refreshToken, REFRESH_SECRET)).rejects.toThrow();
  });

  it("rejects tampered tokens and computes deterministic SHA-256 token hashes", async () => {
    const token = await signAccessToken(
      { userId: "user_1", email: "linh@example.com", name: "Linh" },
      ACCESS_SECRET
    );
    const tampered = `${token.slice(0, -4)}xxxx`;

    await expect(verifyAccessToken(tampered, ACCESS_SECRET)).rejects.toThrow();

    const digest1 = hashToken(token);
    const digest2 = hashToken(token);
    expect(digest1).toBe(digest2);
    expect(digest1).toHaveLength(64);
    expect(digest1).not.toBe(token);
  });
});

import { describe, expect, it } from "vitest";
import { resolveSessionState } from "./auth-session";
import { signAccessToken } from "@/lib/jwt";

const SECRET = "session_test_access_secret_32_characters_min";

describe("resolveSessionState", () => {
  it("returns unauthenticated when token is missing or invalid", async () => {
    expect(
      await resolveSessionState({
        accessToken: undefined,
        accessSecret: SECRET,
        findUserById: async () => null
      })
    ).toEqual({ status: "unauthenticated" });

    expect(
      await resolveSessionState({
        accessToken: "invalid.jwt.token",
        accessSecret: SECRET,
        findUserById: async () => null
      })
    ).toEqual({ status: "unauthenticated" });
  });

  it("returns missing_user when JWT is valid but user row does not exist", async () => {
    const token = await signAccessToken(
      { userId: "usr_deleted", email: "gone@example.com", name: "Gone" },
      SECRET
    );

    const state = await resolveSessionState({
      accessToken: token,
      accessSecret: SECRET,
      findUserById: async () => null
    });
    expect(state).toEqual({ status: "missing_user" });
  });

  it("returns authenticated user when JWT is valid and user exists, and propagates DB failures", async () => {
    const token = await signAccessToken(
      { userId: "usr_1", email: "ok@example.com", name: "Ok User" },
      SECRET
    );

    const okState = await resolveSessionState({
      accessToken: token,
      accessSecret: SECRET,
      findUserById: async (id) => ({ id, email: "ok@example.com", name: "Ok User" })
    });
    expect(okState).toEqual({
      status: "authenticated",
      user: { id: "usr_1", email: "ok@example.com", name: "Ok User" }
    });

    await expect(
      resolveSessionState({
        accessToken: token,
        accessSecret: SECRET,
        findUserById: async () => {
          throw new Error("DB connection lost");
        }
      })
    ).rejects.toThrow("DB connection lost");
  });
});

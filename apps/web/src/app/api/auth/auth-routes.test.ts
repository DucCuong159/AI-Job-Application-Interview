import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  handleLogin,
  handleLogout,
  handleMe,
  handleRefreshGet,
  handleRefreshPost,
  handleRegister
} from "@/features/auth/server/auth-handlers";
import type { AuthDbClient, AuthSecrets } from "@/features/auth/server/auth-service";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from "@/lib/cookies";

const TEST_SECRETS: AuthSecrets = {
  accessSecret: "route_test_access_secret_at_least_32_characters",
  refreshSecret: "route_test_refresh_secret_at_least_32_characters"
};

function createTestAuthDb(): AuthDbClient {
  const users: Array<{ id: string; email: string; name: string; passwordHash: string }> = [];
  const refreshTokens: Array<{
    id: string;
    tokenHash: string;
    userId: string;
    expiresAt: Date;
    revokedAt: Date | null;
    replacedById: string | null;
  }> = [];
  let seq = 1;

  function makeTx(): Omit<AuthDbClient, "$transaction"> {
    return {
      user: {
        async findByEmailForLogin(email) {
          return users.find((u) => u.email === email) ?? null;
        },
        async existsByEmail(email) {
          return users.some((u) => u.email === email);
        },
        async create({ data }) {
          const user = {
            id: `usr_${seq++}`,
            email: data.email,
            name: data.name,
            passwordHash: data.passwordHash
          };
          users.push(user);
          return { id: user.id, email: user.email, name: user.name };
        }
      },
      refreshToken: {
        async findUnique({ where }) {
          const row = refreshTokens.find((rt) => rt.tokenHash === where.tokenHash);
          if (!row) return null;
          const user = users.find((u) => u.id === row.userId);
          if (!user) return null;
          return { ...row, user: { id: user.id, email: user.email, name: user.name } };
        },
        async create({ data }) {
          const row = {
            id: data.id ?? `rt_${seq++}`,
            tokenHash: data.tokenHash,
            userId: data.userId,
            expiresAt: data.expiresAt,
            revokedAt: null,
            replacedById: null
          };
          refreshTokens.push(row);
          return row;
        },
        async update({ where, data }) {
          const row = refreshTokens.find((rt) => rt.id === where.id);
          if (!row) throw new Error("Not found");
          if (data.revokedAt !== undefined) row.revokedAt = data.revokedAt;
          if (data.replacedById !== undefined) row.replacedById = data.replacedById;
          return row;
        },
        async updateMany({ where, data }) {
          let count = 0;
          for (const row of refreshTokens) {
            const matchId = where.id !== undefined ? row.id === where.id : true;
            const matchUser = where.userId !== undefined ? row.userId === where.userId : true;
            const matchNull = where.revokedAt === null ? row.revokedAt === null : true;
            const matchToken =
              where.tokenHash !== undefined ? row.tokenHash === where.tokenHash : true;
            if (matchId && matchUser && matchNull && matchToken) {
              row.revokedAt = data.revokedAt;
              count++;
            }
          }
          return { count };
        }
      }
    };
  }

  const base = makeTx();
  return {
    ...base,
    async $transaction<T>(fn: (tx: Omit<AuthDbClient, "$transaction">) => Promise<T>): Promise<T> {
      const usersSnap = users.map((u) => ({ ...u }));
      const tokensSnap = refreshTokens.map((rt) => ({
        ...rt,
        expiresAt: new Date(rt.expiresAt),
        revokedAt: rt.revokedAt ? new Date(rt.revokedAt) : null
      }));
      try {
        return await fn(makeTx());
      } catch (error) {
        users.splice(0, users.length, ...usersSnap);
        refreshTokens.splice(0, refreshTokens.length, ...tokensSnap);
        throw error;
      }
    }
  };
}

function makeJsonRequest(url: string, method: string, body?: unknown, cookieHeader?: string) {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (cookieHeader) {
    headers.set("cookie", cookieHeader);
  }
  return new NextRequest(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
}

describe("auth route handlers", () => {
  it("registers, reads /me, rotates refresh token via POST & GET, detects reuse, and logs out", async () => {
    const db = createTestAuthDb();

    // 1. Register
    const regReq = makeJsonRequest("http://localhost:3000/api/auth/register", "POST", {
      name: "An Pham",
      email: "an.pham@example.com",
      password: "Password123"
    });
    const regRes = await handleRegister(regReq, { db, secrets: TEST_SECRETS });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as { user: { email: string } };
    expect(regJson.user.email).toBe("an.pham@example.com");

    const accessCookie = regRes.cookies.get(ACCESS_COOKIE_NAME);
    const refreshCookie = regRes.cookies.get(REFRESH_COOKIE_NAME);
    expect(accessCookie?.httpOnly).toBe(true);
    expect(accessCookie?.sameSite).toBe("lax");
    expect(refreshCookie?.httpOnly).toBe(true);
    expect(refreshCookie?.value).toBeTruthy();

    // 2. Duplicate register -> 409
    const dupRes = await handleRegister(
      makeJsonRequest("http://localhost:3000/api/auth/register", "POST", {
        name: "An Pham",
        email: "an.pham@example.com",
        password: "Password123"
      }),
      { db, secrets: TEST_SECRETS }
    );
    expect(dupRes.status).toBe(409);

    // 3. GET /me with valid access cookie -> 200
    const meRes = await handleMe(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "GET",
        undefined,
        `${ACCESS_COOKIE_NAME}=${accessCookie?.value ?? ""}`
      ),
      { secrets: TEST_SECRETS }
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { user: { email: string } };
    expect(meJson.user.email).toBe("an.pham@example.com");

    // 4. POST /refresh rotates refresh token
    const postRefreshRes = await handleRefreshPost(
      makeJsonRequest(
        "http://localhost:3000/api/auth/refresh",
        "POST",
        undefined,
        `${REFRESH_COOKIE_NAME}=${refreshCookie?.value ?? ""}`
      ),
      { db, secrets: TEST_SECRETS }
    );
    expect(postRefreshRes.status).toBe(200);
    const rotatedRefresh = postRefreshRes.cookies.get(REFRESH_COOKIE_NAME)?.value;
    expect(rotatedRefresh).toBeTruthy();
    expect(rotatedRefresh).not.toBe(refreshCookie?.value);

    // 5. GET /refresh?next=//evil.com sanitizes redirect to /dashboard and rotates again
    const getRefreshRes = await handleRefreshGet(
      makeJsonRequest(
        "http://localhost:3000/api/auth/refresh?next=%2F%2Fevil.com",
        "GET",
        undefined,
        `${REFRESH_COOKIE_NAME}=${rotatedRefresh ?? ""}`
      ),
      { db, secrets: TEST_SECRETS }
    );
    expect(getRefreshRes.status).toBe(307);
    expect(getRefreshRes.headers.get("location")).toBe("http://localhost:3000/dashboard");
    const thirdRefresh = getRefreshRes.cookies.get(REFRESH_COOKIE_NAME)?.value;
    expect(thirdRefresh).toBeTruthy();

    // 6. Reuse detection on POST /refresh clears cookies and returns 401
    const replayRes = await handleRefreshPost(
      makeJsonRequest(
        "http://localhost:3000/api/auth/refresh",
        "POST",
        undefined,
        `${REFRESH_COOKIE_NAME}=${refreshCookie?.value ?? ""}`
      ),
      { db, secrets: TEST_SECRETS }
    );
    expect(replayRes.status).toBe(401);
    expect(replayRes.cookies.get(ACCESS_COOKIE_NAME)?.value).toBe("");
    expect(replayRes.cookies.get(REFRESH_COOKIE_NAME)?.value).toBe("");

    // 7. Login & Logout
    const badLogin = await handleLogin(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "an.pham@example.com",
        password: "WrongPassword1"
      }),
      { db, secrets: TEST_SECRETS }
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await handleLogin(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "an.pham@example.com",
        password: "Password123"
      }),
      { db, secrets: TEST_SECRETS }
    );
    expect(goodLogin.status).toBe(200);
    const loginRefresh = goodLogin.cookies.get(REFRESH_COOKIE_NAME)?.value ?? "";

    const logoutRes = await handleLogout(
      makeJsonRequest(
        "http://localhost:3000/api/auth/logout",
        "POST",
        undefined,
        `${REFRESH_COOKIE_NAME}=${loginRefresh}`
      ),
      { db }
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.cookies.get(REFRESH_COOKIE_NAME)?.value).toBe("");
  });

  it("handles malformed JSON, validation errors, missing cookies, and GET /refresh failures safely", async () => {
    const db = createTestAuthDb();

    const malformedRegister = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad json"
    });
    expect((await handleRegister(malformedRegister, { db, secrets: TEST_SECRETS })).status).toBe(400);

    const invalidRegister = await handleRegister(
      makeJsonRequest("http://localhost:3000/api/auth/register", "POST", {
        name: "A",
        email: "bad",
        password: "123"
      }),
      { db, secrets: TEST_SECRETS }
    );
    expect(invalidRegister.status).toBe(400);

    const malformedLogin = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "not-json"
    });
    expect((await handleLogin(malformedLogin, { db, secrets: TEST_SECRETS })).status).toBe(400);

    const invalidLogin = await handleLogin(
      makeJsonRequest("http://localhost:3000/api/auth/login", "POST", {
        email: "bad-email",
        password: ""
      }),
      { db, secrets: TEST_SECRETS }
    );
    expect(invalidLogin.status).toBe(400);

    const meMissing = await handleMe(makeJsonRequest("http://localhost:3000/api/auth/me", "GET"), {
      secrets: TEST_SECRETS
    });
    expect(meMissing.status).toBe(401);

    const meTampered = await handleMe(
      makeJsonRequest(
        "http://localhost:3000/api/auth/me",
        "GET",
        undefined,
        `${ACCESS_COOKIE_NAME}=invalid.token.value`
      ),
      { secrets: TEST_SECRETS }
    );
    expect(meTampered.status).toBe(401);

    const postRefreshMissing = await handleRefreshPost(
      makeJsonRequest("http://localhost:3000/api/auth/refresh", "POST"),
      { db, secrets: TEST_SECRETS }
    );
    expect(postRefreshMissing.status).toBe(401);
    expect(postRefreshMissing.cookies.get(REFRESH_COOKIE_NAME)?.value).toBe("");

    const getRefreshMissing = await handleRefreshGet(
      makeJsonRequest("http://localhost:3000/api/auth/refresh?next=%2Fscanner%2F1", "GET"),
      { db, secrets: TEST_SECRETS }
    );
    expect(getRefreshMissing.status).toBe(307);
    expect(getRefreshMissing.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fscanner%2F1"
    );
    expect(getRefreshMissing.cookies.get(ACCESS_COOKIE_NAME)?.value).toBe("");

    const getRefreshInvalid = await handleRefreshGet(
      makeJsonRequest(
        "http://localhost:3000/api/auth/refresh?next=%2Fdashboard",
        "GET",
        undefined,
        `${REFRESH_COOKIE_NAME}=tampered`
      ),
      { db, secrets: TEST_SECRETS }
    );
    expect(getRefreshInvalid.status).toBe(307);
    expect(getRefreshInvalid.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fdashboard"
    );
    expect(getRefreshInvalid.cookies.get(REFRESH_COOKIE_NAME)?.value).toBe("");
  });

  it("preserves cookies on CONCURRENT_REFRESH (409 on POST, safeNext redirect on GET)", async () => {
    const db = createTestAuthDb();
    const regRes = await handleRegister(
      makeJsonRequest("http://localhost:3000/api/auth/register", "POST", {
        name: "Race User",
        email: "race@example.com",
        password: "Password123"
      }),
      { db, secrets: TEST_SECRETS }
    );
    const refreshVal = regRes.cookies.get(REFRESH_COOKIE_NAME)?.value ?? "";

    const racedDb: AuthDbClient = {
      ...db,
      async $transaction(fn) {
        return db.$transaction((tx) =>
          fn({
            ...tx,
            refreshToken: {
              ...tx.refreshToken,
              async updateMany(args) {
                if (args.where.id && args.where.revokedAt === null) {
                  return { count: 0 };
                }
                return tx.refreshToken.updateMany(args);
              }
            }
          })
        );
      }
    };

    const postRes = await handleRefreshPost(
      makeJsonRequest(
        "http://localhost:3000/api/auth/refresh",
        "POST",
        undefined,
        `${REFRESH_COOKIE_NAME}=${refreshVal}`
      ),
      { db: racedDb, secrets: TEST_SECRETS }
    );
    expect(postRes.status).toBe(409);
    expect(postRes.cookies.get(ACCESS_COOKIE_NAME)).toBeUndefined();
    expect(postRes.cookies.get(REFRESH_COOKIE_NAME)).toBeUndefined();

    const getRes = await handleRefreshGet(
      makeJsonRequest(
        "http://localhost:3000/api/auth/refresh?next=%2Fdashboard",
        "GET",
        undefined,
        `${REFRESH_COOKIE_NAME}=${refreshVal}`
      ),
      { db: racedDb, secrets: TEST_SECRETS }
    );
    expect(getRes.status).toBe(307);
    expect(getRes.headers.get("location")).toBe("http://localhost:3000/dashboard");
    expect(getRes.cookies.get(ACCESS_COOKIE_NAME)).toBeUndefined();
    expect(getRes.cookies.get(REFRESH_COOKIE_NAME)).toBeUndefined();
  });
});

import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import {
  AuthError,
  loginUser,
  logoutUser,
  registerUser,
  rotateRefreshToken,
  type AuthDbClient,
} from "./auth-service";
import {
  hashToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from "./jwt";

interface StoredUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
}

interface StoredRefreshToken {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  createdAt: Date;
}

const TEST_SECRETS = {
  accessSecret: "access_secret_key_for_auth_service_tests_32",
  refreshSecret: "refresh_secret_key_for_auth_service_tests_32",
};

function createFakeAuthDb(): {
  db: AuthDbClient;
  users: StoredUser[];
  refreshTokens: StoredRefreshToken[];
} {
  const users: StoredUser[] = [];
  const refreshTokens: StoredRefreshToken[] = [];
  let seq = 1;

  function makeTxClient(): Omit<AuthDbClient, "$transaction"> {
    return {
      user: {
        async findByEmailForLogin(email) {
          return users.find((u) => u.email === email) ?? null;
        },
        async existsByEmail(email) {
          return users.some((u) => u.email === email);
        },
        async create({ data }) {
          const dup = users.some((u) => u.email === data.email);
          if (dup) {
            const err = new Error("Unique constraint failed");
            Object.assign(err, { code: "P2002" });
            throw err;
          }
          const user: StoredUser = {
            id: `usr_${seq++}`,
            email: data.email,
            name: data.name,
            passwordHash: data.passwordHash,
          };
          users.push(user);
          return { id: user.id, email: user.email, name: user.name };
        },
      },
      refreshToken: {
        async findUnique({ where }) {
          const row = refreshTokens.find(
            (rt) => rt.tokenHash === where.tokenHash,
          );
          if (!row) return null;
          const user = users.find((u) => u.id === row.userId);
          if (!user) return null;
          return {
            ...row,
            user: { id: user.id, email: user.email, name: user.name },
          };
        },
        async create({ data }) {
          const row: StoredRefreshToken = {
            id: data.id ?? `rt_${seq++}`,
            tokenHash: data.tokenHash,
            userId: data.userId,
            expiresAt: data.expiresAt,
            revokedAt: null,
            replacedById: null,
            createdAt: new Date(),
          };
          refreshTokens.push(row);
          return row;
        },
        async update({ where, data }) {
          const row = refreshTokens.find((rt) => rt.id === where.id);
          if (!row) throw new Error("RefreshToken not found");
          if (data.revokedAt !== undefined) row.revokedAt = data.revokedAt;
          if (data.replacedById !== undefined)
            row.replacedById = data.replacedById;
          return row;
        },
        async updateMany({ where, data }) {
          let count = 0;
          for (const row of refreshTokens) {
            const matchId = where.id !== undefined ? row.id === where.id : true;
            const matchUser =
              where.userId !== undefined ? row.userId === where.userId : true;
            const matchNull =
              where.revokedAt === null ? row.revokedAt === null : true;
            const matchToken =
              where.tokenHash !== undefined
                ? row.tokenHash === where.tokenHash
                : true;
            if (matchId && matchUser && matchNull && matchToken) {
              row.revokedAt = data.revokedAt;
              count++;
            }
          }
          return { count };
        },
      },
    };
  }

  const base = makeTxClient();

  const client: AuthDbClient = {
    ...base,
    async $transaction<T>(
      fn: (tx: Omit<AuthDbClient, "$transaction">) => Promise<T>,
    ): Promise<T> {
      const usersSnapshot = users.map((u) => ({ ...u }));
      const tokensSnapshot = refreshTokens.map((rt) => ({
        ...rt,
        expiresAt: new Date(rt.expiresAt),
        revokedAt: rt.revokedAt ? new Date(rt.revokedAt) : null,
        createdAt: new Date(rt.createdAt),
      }));
      try {
        return await fn(makeTxClient());
      } catch (error) {
        // Mirror PostgreSQL ROLLBACK semantics when an interactive transaction throws.
        users.splice(0, users.length, ...usersSnapshot);
        refreshTokens.splice(0, refreshTokens.length, ...tokensSnapshot);
        throw error;
      }
    },
  };

  return { db: client, users, refreshTokens };
}

describe("auth-service", () => {
  it("registers a new user with hashed password, stores hashed refresh token, and prevents duplicates", async () => {
    const { db, users, refreshTokens } = createFakeAuthDb();

    const result = await registerUser(
      db,
      { name: "Minh Tran", email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );

    expect(result.user.email).toBe("minh@example.com");
    expect(users).toHaveLength(1);
    expect(users[0]?.passwordHash).not.toBe("Password123");
    expect(
      await bcrypt.compare("Password123", users[0]?.passwordHash ?? ""),
    ).toBe(true);

    expect(refreshTokens).toHaveLength(1);
    expect(refreshTokens[0]?.tokenHash).toBe(
      hashToken(result.tokens.refreshToken),
    );

    const accessPayload = await verifyAccessToken(
      result.tokens.accessToken,
      TEST_SECRETS.accessSecret,
    );
    expect(accessPayload.sub).toBe(result.user.id);

    await expect(
      registerUser(
        db,
        { name: "Minh 2", email: "minh@example.com", password: "Password123" },
        TEST_SECRETS,
      ),
    ).rejects.toMatchObject({ code: "EMAIL_ALREADY_EXISTS", statusCode: 409 });
  });

  it("logs in valid users and rejects bad credentials uniformly", async () => {
    const { db } = createFakeAuthDb();
    await registerUser(
      db,
      { name: "Minh Tran", email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );

    const loggedIn = await loginUser(
      db,
      { email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );
    expect(loggedIn.user.email).toBe("minh@example.com");

    await expect(
      loginUser(
        db,
        { email: "minh@example.com", password: "WrongPassword1" },
        TEST_SECRETS,
      ),
    ).rejects.toBeInstanceOf(AuthError);

    await expect(
      loginUser(
        db,
        { email: "unknown@example.com", password: "Password123" },
        TEST_SECRETS,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", statusCode: 401 });
  });

  it("rotates refresh tokens atomically and commits full-family revocation on reuse", async () => {
    const { db, refreshTokens } = createFakeAuthDb();
    const reg = await registerUser(
      db,
      { name: "Minh Tran", email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );

    const firstRefresh = reg.tokens.refreshToken;
    const rotated = await rotateRefreshToken(db, firstRefresh, TEST_SECRETS);

    expect(rotated.tokens.refreshToken).not.toBe(firstRefresh);
    const verifiedRotated = await verifyRefreshToken(
      rotated.tokens.refreshToken,
      TEST_SECRETS.refreshSecret,
    );

    const oldRow = refreshTokens.find(
      (rt) => rt.tokenHash === hashToken(firstRefresh),
    );
    const newRow = refreshTokens.find(
      (rt) => rt.tokenHash === hashToken(rotated.tokens.refreshToken),
    );
    expect(oldRow?.revokedAt).not.toBeNull();
    expect(oldRow?.replacedById).toBe(newRow?.id);
    expect(newRow?.id).toBe(verifiedRotated.jti);
    expect(newRow?.revokedAt).toBeNull();

    // Replay attack: presenting the already-rotated firstRefresh MUST commit revocation of newRow
    await expect(
      rotateRefreshToken(db, firstRefresh, TEST_SECRETS),
    ).rejects.toMatchObject({
      code: "TOKEN_REUSE_DETECTED",
      statusCode: 401,
    });

    const newRowAfterReplay = refreshTokens.find((rt) => rt.id === newRow?.id);
    expect(newRowAfterReplay?.revokedAt).not.toBeNull();
  });

  it("commits revocation on expired DB refresh tokens and rejects unknown or malformed tokens", async () => {
    const { db, refreshTokens } = createFakeAuthDb();
    const reg = await registerUser(
      db,
      { name: "Minh Tran", email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );

    // Simulate expired DB row while JWT itself is syntactically valid
    const stored = refreshTokens[0];
    expect(stored).toBeDefined();
    if (stored) {
      stored.expiresAt = new Date(Date.now() - 60_000);
    }

    await expect(
      rotateRefreshToken(db, reg.tokens.refreshToken, TEST_SECRETS),
    ).rejects.toMatchObject({
      code: "INVALID_REFRESH_TOKEN",
      statusCode: 401,
    });
    expect(refreshTokens[0]?.revokedAt).not.toBeNull();

    const unknownJwt = await signRefreshToken(
      { userId: reg.user.id, tokenId: "non_existent_rt" },
      TEST_SECRETS.refreshSecret,
    );
    await expect(
      rotateRefreshToken(db, unknownJwt, TEST_SECRETS),
    ).rejects.toMatchObject({
      code: "INVALID_REFRESH_TOKEN",
      statusCode: 401,
    });

    await expect(
      rotateRefreshToken(db, "not.a.jwt", TEST_SECRETS),
    ).rejects.toMatchObject({
      code: "INVALID_REFRESH_TOKEN",
      statusCode: 401,
    });
  });

  it("returns CONCURRENT_REFRESH (409) without revoking active sessions when CAS lock loses a race", async () => {
    const { db, refreshTokens } = createFakeAuthDb();
    const reg1 = await registerUser(
      db,
      { name: "Minh Tran", email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );
    await loginUser(
      db,
      { email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );

    const racedDb: AuthDbClient = {
      ...db,
      async $transaction(fn) {
        return db.$transaction((tx) => {
          let sawTargetedLock = false;
          return fn({
            ...tx,
            refreshToken: {
              ...tx.refreshToken,
              async updateMany(args) {
                if (
                  args.where.id &&
                  args.where.revokedAt === null &&
                  !sawTargetedLock
                ) {
                  sawTargetedLock = true;
                  return { count: 0 };
                }
                return tx.refreshToken.updateMany(args);
              },
            },
          });
        });
      },
    };

    await expect(
      rotateRefreshToken(racedDb, reg1.tokens.refreshToken, TEST_SECRETS),
    ).rejects.toMatchObject({
      code: "CONCURRENT_REFRESH",
      statusCode: 409,
    });

    // Winning sibling sessions remain active rather than being wiped out
    expect(refreshTokens.every((rt) => rt.revokedAt === null)).toBe(true);
  });

  it("revokes presented refresh token on logout without throwing when missing", async () => {
    const { db, refreshTokens } = createFakeAuthDb();
    const reg = await registerUser(
      db,
      { name: "Minh Tran", email: "minh@example.com", password: "Password123" },
      TEST_SECRETS,
    );

    await logoutUser(db, reg.tokens.refreshToken);
    expect(refreshTokens[0]?.revokedAt).not.toBeNull();

    await expect(logoutUser(db, undefined)).resolves.toBeUndefined();
  });
});

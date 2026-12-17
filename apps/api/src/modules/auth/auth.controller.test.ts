import type { Request, Response } from "express";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AuthController } from "./auth.controller";
import { AuthError } from "./auth-service";
import { hashToken, signRefreshToken } from "./jwt";
import { createPrismaAuthDb } from "./prisma-auth-db";
import type { PrismaService } from "../prisma/prisma.service";

function createMockRes() {
  const cookiesSet: Array<{ name: string; value: string }> = [];
  const cookiesCleared: string[] = [];
  const redirects: Array<{ status: number; location: string }> = [];
  const res = {
    setHeader: vi.fn(),
    cookie: vi.fn((name: string, value: string) => {
      cookiesSet.push({ name, value });
    }),
    clearCookie: vi.fn((name: string) => {
      cookiesCleared.push(name);
    }),
    redirect: vi.fn((status: number, location: string) => {
      redirects.push({ status, location });
    }),
  } as unknown as Response;

  return { res, cookiesSet, cookiesCleared, redirects };
}

function createFakePrismaForAuth() {
  const users = [
    {
      id: "usr_1",
      email: "cuong@careeros.dev",
      name: "Cuong Pham",
      passwordHash: "",
    },
  ];
  const tokens: Array<{
    id: string;
    tokenHash: string;
    userId: string;
    expiresAt: Date;
    revokedAt: Date | null;
    replacedById: string | null;
  }> = [];

  const txClient = {
    user: {
      findUnique: vi.fn(
        async ({
          where,
          select,
        }: {
          where: { email?: string; id?: string };
          select?: {
            id?: boolean;
            email?: boolean;
            name?: boolean;
            passwordHash?: boolean;
          };
        }) => {
          const user = users.find((u) =>
            where.email ? u.email === where.email : u.id === where.id,
          );
          if (!user) return null;
          if (select && !select.passwordHash) {
            return { id: user.id, email: user.email, name: user.name };
          }
          return user;
        },
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { email: string; name: string; passwordHash: string };
        }) => {
          const created = { id: `usr_${users.length + 1}`, ...data };
          users.push(created);
          return { id: created.id, email: created.email, name: created.name };
        },
      ),
    },
    refreshToken: {
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        const rt = tokens.find((t) => t.tokenHash === where.tokenHash);
        if (!rt) return null;
        const user = users.find((u) => u.id === rt.userId)!;
        return {
          ...rt,
          user: { id: user.id, email: user.email, name: user.name },
        };
      }),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            id: string;
            tokenHash: string;
            userId: string;
            expiresAt: Date;
          };
        }) => {
          const row = { ...data, revokedAt: null, replacedById: null };
          tokens.push(row);
          return row;
        },
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { replacedById?: string; revokedAt?: Date };
        }) => {
          const row = tokens.find((t) => t.id === where.id)!;
          Object.assign(row, data);
          return row;
        },
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            id?: string;
            userId?: string;
            tokenHash?: string;
            revokedAt?: null;
          };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const row of tokens) {
            const matchId = where.id !== undefined ? row.id === where.id : true;
            const matchUser =
              where.userId !== undefined ? row.userId === where.userId : true;
            const matchHash =
              where.tokenHash !== undefined
                ? row.tokenHash === where.tokenHash
                : true;
            const matchRevoked =
              where.revokedAt === null ? row.revokedAt === null : true;
            if (matchId && matchUser && matchHash && matchRevoked) {
              row.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        },
      ),
    },
  };

  const prisma = {
    ...txClient,
    $transaction: vi.fn(async (fn: (tx: typeof txClient) => Promise<unknown>) =>
      fn(txClient),
    ),
  } as unknown as PrismaService;

  return { prisma, authDb: createPrismaAuthDb(prisma), users, tokens };
}

describe("AuthController", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = "postgresql://u:p@localhost:5432/db";
    process.env.JWT_ACCESS_SECRET = "auth_ctrl_access_secret_at_least_32_chars";
    process.env.JWT_REFRESH_SECRET =
      "auth_ctrl_refresh_secret_at_least_32_chars";
  });

  it("registers and sets HttpOnly access and refresh cookies", async () => {
    const { prisma, authDb } = createFakePrismaForAuth();
    const controller = new AuthController(authDb, prisma);
    const { res, cookiesSet } = createMockRes();

    const result = await controller.register(
      {
        name: "Alice Nguyen",
        email: "alice@careeros.dev",
        password: "Password123",
      },
      res,
    );

    expect(result.user.email).toBe("alice@careeros.dev");
    expect(cookiesSet.map((c) => c.name)).toEqual([
      "career_os_access",
      "career_os_refresh",
    ]);
  });

  it("handles POST /api/auth/refresh rotation and clears cookies on reuse", async () => {
    const { prisma, authDb, tokens } = createFakePrismaForAuth();
    const controller = new AuthController(authDb, prisma);

    const rawToken = await signRefreshToken(
      { userId: "usr_1", tokenId: "rt_1" },
      process.env.JWT_REFRESH_SECRET!,
    );
    tokens.push({
      id: "rt_1",
      tokenHash: hashToken(rawToken),
      userId: "usr_1",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      replacedById: null,
    });

    const okRes = createMockRes();
    const rotated = await controller.refreshPost(
      { cookies: { career_os_refresh: rawToken } } as unknown as Request,
      okRes.res,
    );
    expect(rotated.user.id).toBe("usr_1");
    expect(okRes.cookiesSet.map((c) => c.name)).toEqual([
      "career_os_access",
      "career_os_refresh",
    ]);

    const reuseRes = createMockRes();
    await expect(
      controller.refreshPost(
        { cookies: { career_os_refresh: rawToken } } as unknown as Request,
        reuseRes.res,
      ),
    ).rejects.toMatchObject({ code: "TOKEN_REUSE_DETECTED", statusCode: 401 });
    expect(reuseRes.cookiesCleared).toEqual([
      "career_os_access",
      "career_os_refresh",
    ]);

    const missingRes = createMockRes();
    await expect(
      controller.refreshPost(
        { cookies: {} } as unknown as Request,
        missingRes.res,
      ),
    ).rejects.toBeInstanceOf(AuthError);
    expect(missingRes.cookiesCleared).toEqual([
      "career_os_access",
      "career_os_refresh",
    ]);
  });

  it("handles GET /api/auth/refresh safely for missing cookie and successful 303 redirect", async () => {
    const { prisma, authDb, tokens } = createFakePrismaForAuth();
    const controller = new AuthController(authDb, prisma);

    const missing = createMockRes();
    await controller.refreshGet(
      "//evil.com/phish",
      { cookies: {} } as unknown as Request,
      missing.res,
    );
    expect(missing.cookiesCleared).toEqual([
      "career_os_access",
      "career_os_refresh",
    ]);
    expect(missing.redirects).toEqual([
      { status: 303, location: "/login?next=%2Fdashboard" },
    ]);

    const rawToken = await signRefreshToken(
      { userId: "usr_1", tokenId: "rt_get" },
      process.env.JWT_REFRESH_SECRET!,
    );
    tokens.push({
      id: "rt_get",
      tokenHash: hashToken(rawToken),
      userId: "usr_1",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      replacedById: null,
    });

    const valid = createMockRes();
    await controller.refreshGet(
      "/scanner/app_1?tab=edit",
      { cookies: { career_os_refresh: rawToken } } as unknown as Request,
      valid.res,
    );
    expect(valid.cookiesSet.map((c) => c.name)).toEqual([
      "career_os_access",
      "career_os_refresh",
    ]);
    expect(valid.redirects).toEqual([
      { status: 303, location: "/scanner/app_1?tab=edit" },
    ]);
  });

  it("clears cookies on logout and returns user in GET /api/auth/me", async () => {
    const { prisma, authDb } = createFakePrismaForAuth();
    const controller = new AuthController(authDb, prisma);

    const logoutRes = createMockRes();
    const out = await controller.logout(
      { cookies: {} } as unknown as Request,
      logoutRes.res,
    );
    expect(out).toEqual({ ok: true });
    expect(logoutRes.cookiesCleared).toEqual([
      "career_os_access",
      "career_os_refresh",
    ]);

    const payload = await controller.me({
      userId: "usr_1",
      email: "cuong@careeros.dev",
      name: "Cuong Pham",
    });
    expect(payload).toEqual({
      user: { id: "usr_1", email: "cuong@careeros.dev", name: "Cuong Pham" },
    });
  });
});

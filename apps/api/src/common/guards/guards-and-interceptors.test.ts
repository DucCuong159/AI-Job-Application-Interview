import "reflect-metadata";
import {
  ConflictException,
  HttpException,
  type ExecutionContext
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { lastValueFrom, of, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { RedisRateLimitGuard } from "./redis-rate-limit.guard";
import { IdempotencyInterceptor } from "../interceptors/idempotency.interceptor";
import { signAccessToken } from "../../modules/auth/jwt";
import type { RedisService } from "../../modules/redis/redis.service";

function createMockHttpContext(overrides: {
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
  userId?: string;
} = {}) {
  const responseHeaders = new Map<string, string>();
  let statusCode = 201;

  const request = {
    cookies: overrides.cookies ?? {},
    headers: overrides.headers ?? {},
    user: overrides.userId
      ? { userId: overrides.userId, email: "demo@careeros.dev", name: "Demo" }
      : undefined,
    ip: "127.0.0.1",
    method: "POST",
    url: "/api/scans"
  };

  const response = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    setHeader(name: string, value: string) {
      responseHeaders.set(name.toLowerCase(), value);
    },
    headers: responseHeaders
  };

  const ctx = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response
    }),
    getHandler: () => function handler() {},
    getClass: () => class DummyController {}
  } as unknown as ExecutionContext;

  return { ctx, request, response, responseHeaders };
}

describe("JwtAuthGuard, RedisRateLimitGuard, and IdempotencyInterceptor", () => {
  it("JwtAuthGuard authenticates via cookie and rejects missing/invalid tokens", async () => {
    process.env.DATABASE_URL = "postgresql://u:p@localhost:5432/db";
    process.env.JWT_ACCESS_SECRET = "test_access_secret_at_least_32_chars_long";
    process.env.JWT_REFRESH_SECRET = "test_refresh_secret_at_least_32_chars_long";

    const guard = new JwtAuthGuard();
    const empty = createMockHttpContext();
    await expect(guard.canActivate(empty.ctx)).rejects.toThrow();

    const token = await signAccessToken(
      { userId: "usr_1", email: "cuong@careeros.dev", name: "Cuong Pham" },
      process.env.JWT_ACCESS_SECRET
    );
    const valid = createMockHttpContext({
      cookies: { career_os_access: token }
    });
    await expect(guard.canActivate(valid.ctx)).resolves.toBe(true);
    expect(valid.request.user).toEqual({
      userId: "usr_1",
      email: "cuong@careeros.dev",
      name: "Cuong Pham"
    });
  });

  it("RedisRateLimitGuard enforces sliding window and sets Retry-After on 429", async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue({
        limit: 20,
        windowSec: 3600,
        prefix: "scans"
      })
    } as unknown as Reflector;

    const redis = {
      checkSlidingWindowRateLimit: vi
        .fn()
        .mockResolvedValueOnce({ allowed: true, remaining: 19, resetAfterSec: 3600 })
        .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAfterSec: 120 })
    } as unknown as RedisService;

    const guard = new RedisRateLimitGuard(reflector, redis);
    const ctx1 = createMockHttpContext({ userId: "usr_1" });
    await expect(guard.canActivate(ctx1.ctx)).resolves.toBe(true);

    const ctx2 = createMockHttpContext({ userId: "usr_1" });
    await expect(guard.canActivate(ctx2.ctx)).rejects.toBeInstanceOf(HttpException);
    expect(ctx2.responseHeaders.get("retry-after")).toBe("120");
  });

  it("IdempotencyInterceptor caches response, replays CACHED, rejects IN_PROGRESS, and releases lock on error", async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue({ scope: "create-scan" })
    } as unknown as Reflector;

    const redis = {
      acquireIdempotencyLock: vi
        .fn()
        .mockResolvedValueOnce({ status: "ACQUIRED", lockToken: "tok_1" })
        .mockResolvedValueOnce({ status: "CACHED", statusCode: 201, body: { id: "app_1" } })
        .mockResolvedValueOnce({ status: "IN_PROGRESS" })
        .mockResolvedValueOnce({ status: "ACQUIRED", lockToken: "tok_fail" }),
      setIdempotencyResponse: vi.fn().mockResolvedValue(undefined),
      releaseIdempotencyLock: vi.fn().mockResolvedValue(undefined)
    } as unknown as RedisService;

    const interceptor = new IdempotencyInterceptor(reflector, redis);

    const first = createMockHttpContext({
      userId: "usr_1",
      headers: { "idempotency-key": "k-123" }
    });
    const out1 = await lastValueFrom(
      await interceptor.intercept(first.ctx, { handle: () => of({ id: "app_1" }) })
    );
    expect(out1).toEqual({ id: "app_1" });
    expect(redis.setIdempotencyResponse).toHaveBeenCalledWith(
      "idemp:create-scan:usr_1:k-123",
      201,
      { id: "app_1" },
      300
    );

    const replay = createMockHttpContext({
      userId: "usr_1",
      headers: { "idempotency-key": "k-123" }
    });
    const handlerSpy = vi.fn(() => of({ id: "should_not_run" }));
    const out2 = await lastValueFrom(
      await interceptor.intercept(replay.ctx, { handle: handlerSpy })
    );
    expect(out2).toEqual({ id: "app_1" });
    expect(handlerSpy).not.toHaveBeenCalled();
    expect(replay.responseHeaders.get("x-idempotency-replayed")).toBe("true");

    const inFlight = createMockHttpContext({
      userId: "usr_1",
      headers: { "idempotency-key": "k-123" }
    });
    await expect(
      interceptor.intercept(inFlight.ctx, { handle: () => of({}) })
    ).rejects.toBeInstanceOf(ConflictException);

    const failed = createMockHttpContext({
      userId: "usr_1",
      headers: { "idempotency-key": "k-fail" }
    });
    await expect(
      lastValueFrom(
        await interceptor.intercept(failed.ctx, {
          handle: () => throwError(() => new Error("boom"))
        })
      )
    ).rejects.toThrow("boom");
    expect(redis.releaseIdempotencyLock).toHaveBeenCalledWith(
      "idemp:create-scan:usr_1:k-fail",
      "tok_fail"
    );
  });
});

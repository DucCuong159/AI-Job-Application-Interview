import { randomUUID } from "node:crypto";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";
import { getApiEnv } from "../../config/env";

export interface SlidingWindowResult {
  allowed: boolean;
  remaining: number;
  resetAfterSec: number;
}

export type IdempotencyAcquireResult =
  | { status: "ACQUIRED"; lockToken: string }
  | { status: "IN_PROGRESS" }
  | { status: "CACHED"; statusCode: number; body: unknown };

const IN_PROGRESS_PREFIX = "__IN_PROGRESS__:";

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local minScore = now - windowMs

redis.call("ZREMRANGEBYSCORE", key, "-inf", minScore)
local current = redis.call("ZCARD", key)

if current >= limit then
  local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
  local resetMs = windowMs
  if oldest[2] ~= nil then
    resetMs = math.max(1000, (tonumber(oldest[2]) + windowMs) - now)
  end
  return { 0, 0, math.ceil(resetMs / 1000) }
end

redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, windowMs)

local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
local resetMs = windowMs
if oldest[2] ~= nil then
  resetMs = math.max(1000, (tonumber(oldest[2]) + windowMs) - now)
end

return { 1, math.max(0, limit - (current + 1)), math.ceil(resetMs / 1000) }
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor() {
    const env = getApiEnv();
    this.client = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });
  }

  getClient(): Redis {
    return this.client;
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async checkSlidingWindowRateLimit(input: {
    key: string;
    limit: number;
    windowSec: number;
    nowMs?: number;
  }): Promise<SlidingWindowResult> {
    const nowMs = input.nowMs ?? Date.now();
    const windowMs = input.windowSec * 1000;
    const member = `${nowMs}:${randomUUID()}`;

    const raw = (await this.client.eval(
      SLIDING_WINDOW_LUA,
      1,
      input.key,
      String(nowMs),
      String(windowMs),
      String(input.limit),
      member,
    )) as [number, number, number];

    return {
      allowed: Number(raw[0]) === 1,
      remaining: Number(raw[1] ?? 0),
      resetAfterSec: Math.max(1, Number(raw[2] ?? input.windowSec)),
    };
  }

  async acquireIdempotencyLock(
    key: string,
    lockTtlSec: number,
  ): Promise<IdempotencyAcquireResult> {
    const lockToken = `${IN_PROGRESS_PREFIX}${randomUUID()}`;
    const locked = await this.client.set(
      key,
      lockToken,
      "EX",
      lockTtlSec,
      "NX",
    );
    if (locked === "OK") {
      return { status: "ACQUIRED", lockToken };
    }

    const existing = await this.client.get(key);
    if (!existing || existing.startsWith(IN_PROGRESS_PREFIX)) {
      return { status: "IN_PROGRESS" };
    }

    try {
      const parsed = JSON.parse(existing) as {
        statusCode?: unknown;
        body?: unknown;
      };
      if (typeof parsed.statusCode === "number") {
        return {
          status: "CACHED",
          statusCode: parsed.statusCode,
          body: parsed.body,
        };
      }
    } catch {
      // Treat malformed payload as still processing/unreplayable.
    }

    return { status: "IN_PROGRESS" };
  }

  async setIdempotencyResponse(
    key: string,
    statusCode: number,
    body: unknown,
    cacheTtlSec: number,
  ): Promise<void> {
    const serialized = JSON.stringify({ statusCode, body });
    await this.client.set(key, serialized, "EX", cacheTtlSec);
  }

  async releaseIdempotencyLock(key: string, lockToken: string): Promise<void> {
    await this.client.eval(RELEASE_LOCK_LUA, 1, key, lockToken);
  }

  async acquireLock(key: string, ttlSec: number): Promise<string | null> {
    const lockToken = randomUUID();
    const acquired = await this.client.set(key, lockToken, "EX", ttlSec, "NX");
    return acquired === "OK" ? lockToken : null;
  }

  async releaseLock(key: string, lockToken: string): Promise<void> {
    await this.client.eval(RELEASE_LOCK_LUA, 1, key, lockToken);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status === "wait") {
      this.client.disconnect();
      return;
    }
    await this.client.quit().catch(() => {
      this.client.disconnect();
    });
  }
}

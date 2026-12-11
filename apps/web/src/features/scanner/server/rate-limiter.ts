import { RATE_LIMIT_MAX_SCANS_PER_HOUR } from "@career-os/shared";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export interface RateLimiter {
  checkAndConsume(userId: string): RateLimitResult;
}

export interface InMemoryRateLimiterOptions {
  maxRequests?: number;
  windowMs?: number;
  now?: () => number;
}

/**
 * In-memory sliding-window rate limiter per user.
 * Suitable for single-instance/dev deployments; injectable clock enables deterministic unit tests.
 */
export function createInMemoryRateLimiter(
  options: InMemoryRateLimiterOptions = {}
): RateLimiter {
  const maxRequests = options.maxRequests ?? RATE_LIMIT_MAX_SCANS_PER_HOUR;
  const windowMs = options.windowMs ?? 60 * 60 * 1000;
  const now = options.now ?? (() => Date.now());
  const buckets = new Map<string, number[]>();

  return {
    checkAndConsume(userId: string): RateLimitResult {
      const currentTime = now();
      const windowStart = currentTime - windowMs;
      const existing = buckets.get(userId) ?? [];
      const active = existing.filter((ts) => ts > windowStart);

      if (active.length >= maxRequests) {
        const oldestActive = active[0] ?? currentTime;
        buckets.set(userId, active);
        return {
          allowed: false,
          remaining: 0,
          resetAtMs: oldestActive + windowMs
        };
      }

      active.push(currentTime);
      buckets.set(userId, active);

      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - active.length),
        resetAtMs: (active[0] ?? currentTime) + windowMs
      };
    }
  };
}

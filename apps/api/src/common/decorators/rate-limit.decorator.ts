import { SetMetadata } from "@nestjs/common";

export const RATE_LIMIT_METADATA_KEY = "career_os:rate_limit";

export interface RateLimitOptions {
  limit: number;
  windowSec: number;
  prefix: string;
}

export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_METADATA_KEY, options);

import { SetMetadata } from "@nestjs/common";

export const IDEMPOTENT_METADATA_KEY = "career_os:idempotent";

export interface IdempotentOptions {
  scope: string;
  lockTtlSec?: number;
  cacheTtlSec?: number;
}

export const Idempotent = (options: IdempotentOptions) =>
  SetMetadata(IDEMPOTENT_METADATA_KEY, options);

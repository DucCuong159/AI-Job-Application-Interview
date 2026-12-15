import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Response } from "express";
import {
  catchError,
  from,
  mergeMap,
  of,
  type Observable,
  throwError,
} from "rxjs";
import { RedisService } from "../../modules/redis/redis.service";
import type { RequestWithUser } from "../decorators/current-user.decorator";
import {
  IDEMPOTENT_METADATA_KEY,
  type IdempotentOptions,
} from "../decorators/idempotent.decorator";

const MAX_IDEMPOTENCY_KEY_LENGTH = 128;
const DEFAULT_LOCK_TTL_SEC = 60;
const DEFAULT_CACHE_TTL_SEC = 300;

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const options = this.reflector.getAllAndOverride<
      IdempotentOptions | undefined
    >(IDEMPOTENT_METADATA_KEY, [context.getHandler(), context.getClass()]);
    if (!options) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithUser>();
    const response = http.getResponse<Response>();

    const rawHeader = request.headers["idempotency-key"];
    const idempotencyKey = (
      Array.isArray(rawHeader) ? rawHeader[0] : rawHeader
    )?.trim();
    if (!idempotencyKey) {
      return next.handle();
    }

    if (idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw new BadRequestException({
        error: {
          code: "VALIDATION_ERROR",
          message: `Idempotency-Key must not exceed ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`,
        },
      });
    }

    const actor = request.user?.userId ?? request.ip ?? "anonymous";
    const redisKey = `idemp:${options.scope}:${actor}:${idempotencyKey}`;
    const lockTtlSec = options.lockTtlSec ?? DEFAULT_LOCK_TTL_SEC;
    const cacheTtlSec = options.cacheTtlSec ?? DEFAULT_CACHE_TTL_SEC;

    const acquired = await this.redis.acquireIdempotencyLock(
      redisKey,
      lockTtlSec,
    );
    if (acquired.status === "IN_PROGRESS") {
      throw new ConflictException({
        error: {
          code: "DUPLICATE_IN_FLIGHT",
          message:
            "A request with this Idempotency-Key is already being processed",
        },
      });
    }

    if (acquired.status === "CACHED") {
      response.status(acquired.statusCode);
      response.setHeader("X-Idempotency-Replayed", "true");
      return of(acquired.body);
    }

    return next.handle().pipe(
      mergeMap((body) =>
        from(
          this.redis
            .setIdempotencyResponse(
              redisKey,
              response.statusCode,
              body,
              cacheTtlSec,
            )
            .catch(() => undefined),
        ).pipe(mergeMap(() => of(body))),
      ),
      catchError((error: unknown) =>
        from(
          this.redis
            .releaseIdempotencyLock(redisKey, acquired.lockToken)
            .catch(() => undefined),
        ).pipe(mergeMap(() => throwError(() => error))),
      ),
    );
  }
}

import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Response } from "express";
import { RedisService } from "../../modules/redis/redis.service";
import type { RequestWithUser } from "../decorators/current-user.decorator";
import {
  RATE_LIMIT_METADATA_KEY,
  type RateLimitOptions,
} from "../decorators/rate-limit.decorator";

@Injectable()
export class RedisRateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<
      RateLimitOptions | undefined
    >(RATE_LIMIT_METADATA_KEY, [context.getHandler(), context.getClass()]);
    if (!options) {
      return true;
    }

    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithUser>();
    const response = http.getResponse<Response>();

    const actor = request.user?.userId ?? request.ip ?? "anonymous";
    const key = `rl:${options.prefix}:${actor}`;
    const result = await this.redis.checkSlidingWindowRateLimit({
      key,
      limit: options.limit,
      windowSec: options.windowSec,
    });

    if (!result.allowed) {
      response.setHeader("Retry-After", String(result.resetAfterSec));
      throw new HttpException(
        {
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: `Rate limit exceeded. Try again in ${result.resetAfterSec} seconds.`,
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}

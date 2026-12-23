import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { getApiEnv } from "../../config/env";
import { ACCESS_COOKIE_NAME } from "../../modules/auth/cookies";
import { verifyAccessToken } from "../../modules/auth/jwt";
import type { RequestWithUser } from "../decorators/current-user.decorator";

function extractBearerToken(
  authorization: string | string[] | undefined,
): string | undefined {
  const raw = Array.isArray(authorization) ? authorization[0] : authorization;
  if (!raw || !raw.startsWith("Bearer ")) {
    return undefined;
  }
  const token = raw.slice("Bearer ".length).trim();
  return token.length > 0 ? token : undefined;
}

/**
 * Attaches `request.user` when a valid access JWT cookie/bearer token is present,
 * but always allows anonymous requests through for public read endpoints that show `isOwner`.
 */
@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const cookieToken = request.cookies?.[ACCESS_COOKIE_NAME];
    const token =
      cookieToken || extractBearerToken(request.headers.authorization);

    if (!token) {
      return true;
    }

    try {
      const payload = await verifyAccessToken(
        token,
        getApiEnv().JWT_ACCESS_SECRET,
      );
      request.user = {
        userId: payload.sub,
        email: payload.email,
        name: payload.name,
      };
    } catch {
      // Anonymous fallback when cookie is expired or invalid.
    }

    return true;
  }
}

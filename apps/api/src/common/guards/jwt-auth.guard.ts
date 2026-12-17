import {
  Injectable,
  UnauthorizedException,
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

@Injectable()
export class JwtAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const cookieToken = request.cookies?.[ACCESS_COOKIE_NAME];
    const token =
      cookieToken || extractBearerToken(request.headers.authorization);

    if (!token) {
      throw new UnauthorizedException({
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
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
      return true;
    } catch {
      throw new UnauthorizedException({
        error: { code: "UNAUTHORIZED", message: "Invalid or expired session" },
      });
    }
  }
}

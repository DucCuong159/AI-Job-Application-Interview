import type { NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME } from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { verifyAccessToken } from "@/lib/jwt";

export class AuthRequiredError extends Error {
  public readonly statusCode = 401;
  public readonly code = "UNAUTHORIZED";

  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthRequiredError";
  }
}

export interface AuthenticatedUser {
  userId: string;
}

/**
 * Verifies the Access JWT from the HttpOnly cookie and returns `{ userId }`.
 * Throws `AuthRequiredError` (401) if the cookie is missing or invalid.
 */
export async function requireUser(
  request: NextRequest,
  secret: string = getServerEnv().JWT_ACCESS_SECRET
): Promise<AuthenticatedUser> {
  const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  if (!token) {
    throw new AuthRequiredError("Authentication required");
  }

  try {
    const payload = await verifyAccessToken(token, secret);
    return { userId: payload.sub };
  } catch {
    throw new AuthRequiredError("Invalid or expired session");
  }
}

/**
 * Detects Prisma P2003 foreign-key constraint failures (e.g. deleted user with
 * a still-valid Access JWT) so handlers can map them to 401 Unauthorized.
 */
export function isMissingUserForeignKeyError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  return (error as { code?: unknown }).code === "P2003";
}

import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from "./lib/cookies";
import { verifyAccessToken } from "./lib/jwt";
import { evaluateProxyRequest } from "./lib/proxy-logic";

function getAccessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_ACCESS_SECRET must be configured with at least 32 characters");
  }
  return secret;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const accessSecret = getAccessSecret();
  const accessToken = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;

  let hasAccessTokenValid = false;
  if (accessToken) {
    try {
      await verifyAccessToken(accessToken, accessSecret);
      hasAccessTokenValid = true;
    } catch {
      hasAccessTokenValid = false;
    }
  }

  const decision = evaluateProxyRequest({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    method: request.method,
    hasAccessTokenValid,
    hasRefreshCookie: Boolean(refreshToken)
  });

  if (decision.action === "json_401") {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (decision.action === "redirect") {
    const response = NextResponse.redirect(new URL(decision.location, request.url));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/scanner/:path*",
    "/interview/:path*",
    "/debrief/:path*",
    "/vault/:path*",
    "/question-bank/:path*/practice",
    "/api/scans/:path*",
    "/api/interviews/:path*",
    "/api/debriefs/:path*",
    "/api/questions",
    "/api/questions/:path*",
    "/api/auth/me",
    "/login",
    "/register"
  ]
};

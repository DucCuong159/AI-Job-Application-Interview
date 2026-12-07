import type { NextResponse } from "next/server";
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from "./jwt";

export const ACCESS_COOKIE_NAME = "career_os_access";
export const REFRESH_COOKIE_NAME = "career_os_refresh";

function getCookieBaseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/"
  };
}

export function setAuthCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken: string }
): void {
  const base = getCookieBaseOptions();
  response.cookies.set(ACCESS_COOKIE_NAME, tokens.accessToken, {
    ...base,
    maxAge: ACCESS_TOKEN_TTL_SECONDS
  });
  response.cookies.set(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    ...base,
    maxAge: REFRESH_TOKEN_TTL_SECONDS
  });
}

export function clearAuthCookies(response: NextResponse): void {
  const base = getCookieBaseOptions();
  response.cookies.set(ACCESS_COOKIE_NAME, "", {
    ...base,
    maxAge: 0
  });
  response.cookies.set(REFRESH_COOKIE_NAME, "", {
    ...base,
    maxAge: 0
  });
}


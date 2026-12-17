import type { Response } from "express";
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from "./jwt";

export const ACCESS_COOKIE_NAME = "career_os_access";
export const REFRESH_COOKIE_NAME = "career_os_refresh";

function getCookieBaseOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

export function setAuthCookies(
  response: Response,
  tokens: { accessToken: string; refreshToken: string },
): void {
  const base = getCookieBaseOptions();
  response.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    ...base,
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  response.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    ...base,
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
}

export function clearAuthCookies(response: Response): void {
  const base = getCookieBaseOptions();
  response.clearCookie(ACCESS_COOKIE_NAME, base);
  response.clearCookie(REFRESH_COOKIE_NAME, base);
}

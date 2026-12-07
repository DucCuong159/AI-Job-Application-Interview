import { NextResponse, type NextRequest } from "next/server";
import { loginSchema, registerSchema } from "@career-os/shared";
import {
  AuthError,
  loginUser,
  logoutUser,
  registerUser,
  rotateRefreshToken,
  type AuthDbClient,
  type AuthSecrets
} from "./auth-service";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME, clearAuthCookies, setAuthCookies } from "@/lib/cookies";
import { verifyAccessToken } from "@/lib/jwt";
import { sanitizeNextPath } from "@/lib/proxy-logic";

export interface AuthHandlerDeps {
  db: AuthDbClient;
  secrets: AuthSecrets;
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

async function readJsonSafely(request: NextRequest): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

export async function handleRegister(
  request: NextRequest,
  deps: AuthHandlerDeps
): Promise<NextResponse> {
  const body = await readJsonSafely(request);
  if (!body.ok) {
    return noStore(
      NextResponse.json(
        { error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } },
        { status: 400 }
      )
    );
  }

  const parsed = registerSchema.safeParse(body.data);
  if (!parsed.success) {
    return noStore(
      NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid registration input",
            details: parsed.error.issues
          }
        },
        { status: 400 }
      )
    );
  }

  try {
    const session = await registerUser(deps.db, parsed.data, deps.secrets);
    const response = noStore(NextResponse.json({ user: session.user }, { status: 201 }));
    setAuthCookies(response, session.tokens);
    return response;
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      return noStore(
        NextResponse.json(
          { error: { code: error.code, message: error.message } },
          { status: error.statusCode }
        )
      );
    }
    throw error;
  }
}

export async function handleLogin(
  request: NextRequest,
  deps: AuthHandlerDeps
): Promise<NextResponse> {
  const body = await readJsonSafely(request);
  if (!body.ok) {
    return noStore(
      NextResponse.json(
        { error: { code: "INVALID_JSON", message: "Request body must be valid JSON" } },
        { status: 400 }
      )
    );
  }

  const parsed = loginSchema.safeParse(body.data);
  if (!parsed.success) {
    return noStore(
      NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Invalid login input",
            details: parsed.error.issues
          }
        },
        { status: 400 }
      )
    );
  }

  try {
    const session = await loginUser(deps.db, parsed.data, deps.secrets);
    const response = noStore(NextResponse.json({ user: session.user }, { status: 200 }));
    setAuthCookies(response, session.tokens);
    return response;
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      return noStore(
        NextResponse.json(
          { error: { code: error.code, message: error.message } },
          { status: error.statusCode }
        )
      );
    }
    throw error;
  }
}

export async function handleRefreshPost(
  request: NextRequest,
  deps: AuthHandlerDeps
): Promise<NextResponse> {
  const rawRefresh = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!rawRefresh) {
    const response = noStore(
      NextResponse.json(
        { error: { code: "INVALID_REFRESH_TOKEN", message: "Missing refresh token cookie" } },
        { status: 401 }
      )
    );
    clearAuthCookies(response);
    return response;
  }

  try {
    const session = await rotateRefreshToken(deps.db, rawRefresh, deps.secrets);
    const response = noStore(NextResponse.json({ user: session.user }, { status: 200 }));
    setAuthCookies(response, session.tokens);
    return response;
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      const response = noStore(
        NextResponse.json(
          { error: { code: error.code, message: error.message } },
          { status: error.statusCode }
        )
      );
      if (error.code !== "CONCURRENT_REFRESH") {
        clearAuthCookies(response);
      }
      return response;
    }
    throw error;
  }
}

export async function handleRefreshGet(
  request: NextRequest,
  deps: AuthHandlerDeps
): Promise<NextResponse> {
  const safeNext = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
  const rawRefresh = request.cookies.get(REFRESH_COOKIE_NAME)?.value;

  if (!rawRefresh) {
    const response = noStore(
      NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(safeNext)}`, request.url))
    );
    clearAuthCookies(response);
    return response;
  }

  try {
    const session = await rotateRefreshToken(deps.db, rawRefresh, deps.secrets);
    const response = noStore(NextResponse.redirect(new URL(safeNext, request.url)));
    setAuthCookies(response, session.tokens);
    return response;
  } catch (error: unknown) {
    if (error instanceof AuthError) {
      if (error.code === "CONCURRENT_REFRESH") {
        return noStore(NextResponse.redirect(new URL(safeNext, request.url)));
      }
      const response = noStore(
        NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(safeNext)}`, request.url))
      );
      clearAuthCookies(response);
      return response;
    }
    throw error;
  }
}

export async function handleLogout(
  request: NextRequest,
  deps: { db: AuthDbClient }
): Promise<NextResponse> {
  const rawRefresh = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  await logoutUser(deps.db, rawRefresh);
  const response = noStore(NextResponse.json({ ok: true }, { status: 200 }));
  clearAuthCookies(response);
  return response;
}

export async function handleMe(
  request: NextRequest,
  deps: { secrets: Pick<AuthSecrets, "accessSecret"> }
): Promise<NextResponse> {
  const rawAccess = request.cookies.get(ACCESS_COOKIE_NAME)?.value;
  if (!rawAccess) {
    return noStore(
      NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      )
    );
  }

  try {
    const payload = await verifyAccessToken(rawAccess, deps.secrets.accessSecret);
    return noStore(
      NextResponse.json(
        {
          user: {
            id: payload.sub,
            email: payload.email,
            name: payload.name
          }
        },
        { status: 200 }
      )
    );
  } catch {
    return noStore(
      NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Invalid or expired access token" } },
        { status: 401 }
      )
    );
  }
}

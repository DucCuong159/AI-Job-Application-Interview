import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "./env";

const ALLOWED_PROXY_PREFIXES = [
  "/api/auth",
  "/api/scans",
  "/api/interviews",
  "/api/debriefs",
  "/api/questions",
  "/api/health",
] as const;

const FORWARDED_REQUEST_HEADERS = [
  "cookie",
  "content-type",
  "idempotency-key",
  "accept",
  "authorization",
  "user-agent",
  "x-forwarded-for",
] as const;

const PASSTHROUGH_RESPONSE_HEADERS = [
  "content-type",
  "location",
  "retry-after",
  "x-idempotency-replayed",
] as const;

function isAllowedProxyPath(pathname: string): boolean {
  return ALLOWED_PROXY_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function buildUpstreamUrl(request: NextRequest, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return `${cleanBase}${request.nextUrl.pathname}${request.nextUrl.search}`;
}

/**
 * Forwards an incoming Next.js `/api/*` request to `apps/api` preserving
 * cookies, multi-header `Set-Cookie`, multipart uploads, redirects, and unbuffered SSE streams.
 */
export async function forwardToApi(
  request: NextRequest,
  options?: {
    baseUrl?: string;
    fetchFn?: typeof fetch;
  },
): Promise<Response> {
  if (!isAllowedProxyPath(request.nextUrl.pathname)) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "API route not found" } },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const baseUrl = options?.baseUrl ?? getServerEnv().API_INTERNAL_URL;
  const fetchFn = options?.fetchFn ?? fetch;
  const targetUrl = buildUpstreamUrl(request, baseUrl);

  const upstreamHeaders = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) {
      upstreamHeaders.set(name, value);
    }
  }

  const method = request.method.toUpperCase();
  const hasBody =
    method !== "GET" && method !== "HEAD" && request.body !== null;

  let upstreamResponse: Response;
  try {
    const requestInit: RequestInit & { duplex?: "half" } = {
      method,
      headers: upstreamHeaders,
      redirect: "manual",
      cache: "no-store",
      signal: request.signal,
    };
    if (hasBody && request.body) {
      requestInit.body = request.body;
      requestInit.duplex = "half";
    }
    upstreamResponse = await fetchFn(targetUrl, requestInit);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "API_UPSTREAM_UNAVAILABLE",
          message: "Backend API service is unavailable. Please try again.",
        },
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  const responseHeaders = new Headers();
  for (const name of PASSTHROUGH_RESPONSE_HEADERS) {
    const value = upstreamResponse.headers.get(name);
    if (value !== null) {
      responseHeaders.set(name, value);
    }
  }

  for (const cookieHeader of upstreamResponse.headers.getSetCookie()) {
    responseHeaders.append("set-cookie", cookieHeader);
  }

  const contentType = upstreamResponse.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().includes("text/event-stream")) {
    responseHeaders.set("Cache-Control", "no-cache, no-transform");
    responseHeaders.set("Connection", "keep-alive");
    responseHeaders.set("X-Accel-Buffering", "no");
  } else {
    responseHeaders.set("Cache-Control", "no-store");
  }

  const noBodyStatus =
    upstreamResponse.status === 204 ||
    upstreamResponse.status === 304 ||
    method === "HEAD";

  return new NextResponse(noBodyStatus ? null : upstreamResponse.body, {
    status: upstreamResponse.status,
    headers: responseHeaders,
  });
}

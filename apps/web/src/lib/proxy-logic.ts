export type ProxyDecision =
  | { action: "next" }
  | { action: "json_401" }
  | { action: "redirect"; location: string };

export interface ProxyEvaluationInput {
  pathname: string;
  search: string;
  hasAccessTokenValid: boolean;
  hasRefreshCookie: boolean;
}

const PROTECTED_SSR_PREFIXES = ["/dashboard", "/scanner", "/interview", "/debrief", "/vault"] as const;
const PROTECTED_API_PREFIXES = ["/api/scans", "/api/interviews", "/api/debriefs", "/api/auth/me"] as const;
const AUTH_GUEST_PATHS = ["/login", "/register"] as const;

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function sanitizeNextPath(
  rawPath: string | readonly string[] | null | undefined
): string {
  const candidate = Array.isArray(rawPath) ? rawPath[0] : rawPath;
  if (typeof candidate !== "string" || candidate.length === 0) return "/dashboard";

  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/dashboard";
  }

  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return "/dashboard";
    }
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (
      parsed.origin !== "http://localhost" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//") ||
      parsed.pathname.includes("\\")
    ) {
      return "/dashboard";
    }

    if (
      parsed.pathname.startsWith("/api/auth") ||
      parsed.pathname === "/login" ||
      parsed.pathname === "/register"
    ) {
      return "/dashboard";
    }

    const normalized = `${parsed.pathname}${parsed.search}`;
    if (new URL(normalized, "http://localhost").origin !== "http://localhost") {
      return "/dashboard";
    }

    return normalized;
  } catch {
    return "/dashboard";
  }
}

export function evaluateProxyRequest(input: ProxyEvaluationInput): ProxyDecision {
  const { pathname, search, hasAccessTokenValid, hasRefreshCookie } = input;

  if (AUTH_GUEST_PATHS.some((path) => pathname === path)) {
    if (hasAccessTokenValid) {
      return { action: "redirect", location: "/dashboard" };
    }
    return { action: "next" };
  }

  if (matchesPrefix(pathname, PROTECTED_API_PREFIXES)) {
    if (hasAccessTokenValid) {
      return { action: "next" };
    }
    return { action: "json_401" };
  }

  const isProtectedQuestionPractice =
    pathname.startsWith("/question-bank/") && pathname.endsWith("/practice");

  if (matchesPrefix(pathname, PROTECTED_SSR_PREFIXES) || isProtectedQuestionPractice) {
    if (hasAccessTokenValid) {
      return { action: "next" };
    }

    const safeNext = sanitizeNextPath(`${pathname}${search}`);
    const encodedNext = encodeURIComponent(safeNext);

    if (hasRefreshCookie) {
      return { action: "redirect", location: `/api/auth/refresh?next=${encodedNext}` };
    }

    return { action: "redirect", location: `/login?next=${encodedNext}` };
  }

  return { action: "next" };
}

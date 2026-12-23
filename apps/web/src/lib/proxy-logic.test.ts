import { describe, expect, it } from "vitest";
import { evaluateProxyRequest, sanitizeNextPath } from "./proxy-logic";

describe("sanitizeNextPath", () => {
  it("keeps safe relative internal paths with query parameters", () => {
    expect(sanitizeNextPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeNextPath("/scanner/app_123?tab=xyz")).toBe("/scanner/app_123?tab=xyz");
  });

  it("rejects protocol-relative, external URLs, backslash tricks, and auth loop paths", () => {
    expect(sanitizeNextPath(null)).toBe("/dashboard");
    expect(sanitizeNextPath("")).toBe("/dashboard");
    expect(sanitizeNextPath("//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("https://evil.com/phish")).toBe("/dashboard");
    expect(sanitizeNextPath("http://localhost:3000/dashboard")).toBe("/dashboard");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/a/..//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/.//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/%2e%2e//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/dashboard/../%2e%2e//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath(["/scanner/1?tab=1", "/ignored"])).toBe("/scanner/1?tab=1");
    expect(sanitizeNextPath(["//evil.com", "/dashboard"])).toBe("/dashboard");
    expect(sanitizeNextPath("/dashboard\r\n")).toBe("/dashboard");
    expect(sanitizeNextPath("/dashboard\t")).toBe("/dashboard");
    expect(sanitizeNextPath("javascript:alert(1)")).toBe("/dashboard");
    expect(sanitizeNextPath("/api/auth/refresh")).toBe("/dashboard");
    expect(sanitizeNextPath("/login")).toBe("/dashboard");
  });
});

describe("evaluateProxyRequest", () => {
  it("allows public pages and auth endpoints when unauthenticated", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({ action: "next" });

    expect(
      evaluateProxyRequest({
        pathname: "/api/auth/login",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({ action: "next" });
  });

  it("redirects authenticated users away from /login and /register to /dashboard", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/login",
        search: "",
        hasAccessTokenValid: true,
        hasRefreshCookie: true
      })
    ).toEqual({ action: "redirect", location: "/dashboard" });
  });

  it("allows protected SSR routes when access token is valid", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/dashboard",
        search: "",
        hasAccessTokenValid: true,
        hasRefreshCookie: true
      })
    ).toEqual({ action: "next" });
  });

  it("redirects protected SSR routes with expired access token to /api/auth/refresh when refresh cookie exists", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/scanner/scan_1",
        search: "?mode=edit",
        hasAccessTokenValid: false,
        hasRefreshCookie: true
      })
    ).toEqual({
      action: "redirect",
      location: "/api/auth/refresh?next=%2Fscanner%2Fscan_1%3Fmode%3Dedit"
    });
  });

  it("redirects protected SSR routes to /login when neither access nor refresh cookie is valid", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/dashboard",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({
      action: "redirect",
      location: "/login?next=%2Fdashboard"
    });
  });

  it("returns 401 action for protected API routes without valid access token", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/api/auth/me",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: true
      })
    ).toEqual({ action: "json_401" });

    expect(
      evaluateProxyRequest({
        pathname: "/api/scans",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({ action: "json_401" });

    expect(
      evaluateProxyRequest({
        pathname: "/api/interviews/sess_1/respond",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: true
      })
    ).toEqual({ action: "json_401" });
  });

  it("protects /interview SSR paths identically to /scanner and /dashboard", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/interview/sess_1",
        search: "?tab=room",
        hasAccessTokenValid: false,
        hasRefreshCookie: true
      })
    ).toEqual({
      action: "redirect",
      location: "/api/auth/refresh?next=%2Finterview%2Fsess_1%3Ftab%3Droom"
    });
  });

  it("protects /debrief SSR and /api/debriefs API paths", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/debrief/deb_1",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: true
      })
    ).toEqual({
      action: "redirect",
      location: "/api/auth/refresh?next=%2Fdebrief%2Fdeb_1"
    });

    expect(
      evaluateProxyRequest({
        pathname: "/api/debriefs/deb_1/stream",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: true
      })
    ).toEqual({ action: "json_401" });
  });

  it("protects /vault SSR paths", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/vault",
        search: "?applicationIds=app_1&scope=weak",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({
      action: "redirect",
      location: "/login?next=%2Fvault%3FapplicationIds%3Dapp_1%26scope%3Dweak"
    });
  });

  it("keeps /question-bank public and protects /question-bank/:id/practice", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/question-bank",
        search: "?roles=frontend_developer",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({ action: "next" });

    expect(
      evaluateProxyRequest({
        pathname: "/question-bank/q_123/practice",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({
      action: "redirect",
      location: "/login?next=%2Fquestion-bank%2Fq_123%2Fpractice"
    });

    expect(
      evaluateProxyRequest({
        pathname: "/question-bank/q_123/practice",
        search: "",
        hasAccessTokenValid: false,
        hasRefreshCookie: true
      })
    ).toEqual({
      action: "redirect",
      location: "/api/auth/refresh?next=%2Fquestion-bank%2Fq_123%2Fpractice"
    });
  });

  it("keeps public GET /api/questions open while protecting mutations, transcribe, attempts, and practice", () => {
    expect(
      evaluateProxyRequest({
        pathname: "/api/questions",
        search: "?sort=popular",
        method: "GET",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({ action: "next" });

    expect(
      evaluateProxyRequest({
        pathname: "/api/questions/q_1",
        search: "",
        method: "GET",
        hasAccessTokenValid: false,
        hasRefreshCookie: false
      })
    ).toEqual({ action: "next" });

    for (const req of [
      { pathname: "/api/questions", method: "POST" },
      { pathname: "/api/questions/q_1", method: "PATCH" },
      { pathname: "/api/questions/q_1", method: "DELETE" },
      { pathname: "/api/questions/transcribe", method: "POST" },
      { pathname: "/api/questions/q_1/attempts", method: "GET" },
      { pathname: "/api/questions/q_1/practice", method: "POST" }
    ]) {
      expect(
        evaluateProxyRequest({
          ...req,
          search: "",
          hasAccessTokenValid: false,
          hasRefreshCookie: false
        })
      ).toEqual({ action: "json_401" });
    }
  });
});

import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { forwardToApi } from "./api-proxy";

describe("forwardToApi BFF proxy", () => {
  it("forwards cookies, Idempotency-Key, query string, and preserves multiple Set-Cookie headers", async () => {
    const upstreamHeaders = new Headers({
      "content-type": "application/json",
      "x-idempotency-replayed": "true",
    });
    upstreamHeaders.append(
      "set-cookie",
      "career_os_access=abc; Path=/; HttpOnly",
    );
    upstreamHeaders.append(
      "set-cookie",
      "career_os_refresh=def; Path=/; HttpOnly",
    );

    const fetchFn = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: upstreamHeaders,
      });
    });

    const req = new NextRequest("http://localhost:3000/api/scans?foo=bar", {
      method: "POST",
      headers: {
        cookie: "career_os_access=xyz",
        "idempotency-key": "idem-1",
        "content-type": "application/json",
      },
      body: JSON.stringify({ hello: "world" }),
    });

    const res = await forwardToApi(req, {
      baseUrl: "http://127.0.0.1:4000",
      fetchFn,
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchFn.mock.calls[0]!;
    expect(calledUrl).toBe("http://127.0.0.1:4000/api/scans?foo=bar");
    expect((calledInit?.headers as Headers).get("idempotency-key")).toBe(
      "idem-1",
    );
    expect((calledInit?.headers as Headers).get("cookie")).toBe(
      "career_os_access=xyz",
    );
    expect(calledInit?.redirect).toBe("manual");

    expect(res.status).toBe(201);
    expect(res.headers.get("x-idempotency-replayed")).toBe("true");
    expect(res.headers.getSetCookie()).toEqual([
      "career_os_access=abc; Path=/; HttpOnly",
      "career_os_refresh=def; Path=/; HttpOnly",
    ]);
  });

  it("streams text/event-stream unbuffered without Content-Length buffering", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode("event: token\ndata: {}\n\n"),
        );
        controller.close();
      },
    });

    const fetchFn = vi.fn<typeof fetch>(async () => {
      return new Response(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    });

    const req = new NextRequest(
      "http://localhost:3000/api/interviews/1/respond",
      {
        method: "POST",
        body: JSON.stringify({ action: "answer", content: "Hello" }),
      },
    );

    const res = await forwardToApi(req, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });

    expect(res.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(await res.text()).toContain("event: token");
  });

  it("returns 503 API_UPSTREAM_UNAVAILABLE when NestJS backend is unreachable", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new Error("ECONNREFUSED");
    });

    const req = new NextRequest("http://localhost:3000/api/scans", {
      method: "GET",
    });

    const res = await forwardToApi(req, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: {
        code: "API_UPSTREAM_UNAVAILABLE",
        message: "Backend API service is unavailable. Please try again.",
      },
    });
  });

  it("preserves 303 redirect Location + Set-Cookie headers and handles 204 empty body", async () => {
    const redirectHeaders = new Headers({
      location: "http://localhost:3000/dashboard",
    });
    redirectHeaders.append(
      "set-cookie",
      "career_os_access=newA; Path=/; HttpOnly",
    );
    redirectHeaders.append(
      "set-cookie",
      "career_os_refresh=newR; Path=/; HttpOnly",
    );

    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, { status: 303, headers: redirectHeaders }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const refreshReq = new NextRequest(
      "http://localhost:3000/api/auth/refresh?next=%2Fdashboard",
      { method: "GET", headers: { cookie: "career_os_refresh=oldR" } },
    );
    const refreshRes = await forwardToApi(refreshReq, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });

    expect(refreshRes.status).toBe(303);
    expect(refreshRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );
    expect(refreshRes.headers.getSetCookie()).toEqual([
      "career_os_access=newA; Path=/; HttpOnly",
      "career_os_refresh=newR; Path=/; HttpOnly",
    ]);

    const deleteReq = new NextRequest("http://localhost:3000/api/scans/app_1", {
      method: "DELETE",
    });
    const deleteRes = await forwardToApi(deleteReq, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });
    expect(deleteRes.status).toBe(204);
    expect(deleteRes.body).toBeNull();
  });

  it("blocks disallowed internal paths with 404 and forwards x-forwarded-for", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () => new Response("{}", { status: 200 }),
    );

    const blockedReq = new NextRequest(
      "http://localhost:3000/api/internal/metrics",
      {
        method: "GET",
      },
    );
    const blockedRes = await forwardToApi(blockedReq, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });
    expect(blockedRes.status).toBe(404);
    expect(fetchFn).not.toHaveBeenCalled();

    const allowedReq = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "x-forwarded-for": "203.0.113.5" },
    });
    await forwardToApi(allowedReq, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [, init] = fetchFn.mock.calls[0]!;
    expect((init?.headers as Headers).get("x-forwarded-for")).toBe(
      "203.0.113.5",
    );
  });

  it("allows /api/debriefs requests including SSE stream", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode("event: status\ndata: {\"status\":\"PROCESSING\"}\n\n"),
        );
        controller.close();
      },
    });
    const fetchFn = vi.fn<typeof fetch>(async () => {
      return new Response(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      });
    });

    const req = new NextRequest("http://localhost:3000/api/debriefs/deb_1/stream", {
      method: "GET",
    });
    const res = await forwardToApi(req, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(res.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(await res.text()).toContain("event: status");
  });

  it("allows forwarding /api/questions routes", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const req = new NextRequest("http://localhost:3000/api/questions?sort=popular", {
      method: "GET",
    });
    const res = await forwardToApi(req, {
      baseUrl: "http://localhost:4000",
      fetchFn,
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
  });
});

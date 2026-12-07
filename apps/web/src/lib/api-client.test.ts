import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./api-client";

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("deduplicates concurrent 401 refresh calls and retries requests", async () => {
    let refreshCount = 0;
    let firstAttemptA = true;
    let firstAttemptB = true;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === "/api/auth/refresh") {
        refreshCount++;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url === "/api/cvs") {
        if (firstAttemptA) {
          firstAttemptA = false;
          return new Response(null, { status: 401 });
        }
        return new Response(JSON.stringify({ items: ["cv1"] }), { status: 200 });
      }
      if (url === "/api/scans") {
        if (firstAttemptB) {
          firstAttemptB = false;
          return new Response(null, { status: 401 });
        }
        return new Response(JSON.stringify({ items: ["scan1"] }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const [resA, resB] = await Promise.all([apiFetch("/api/cvs"), apiFetch("/api/scans")]);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(refreshCount).toBe(1);
  });

  it("clones Request inputs with body so post-refresh retry succeeds", async () => {
    let first = true;
    const seenBodies: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith("/api/auth/refresh")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (input instanceof Request) {
        seenBodies.push(await input.text());
      }
      if (first) {
        first = false;
        return new Response(null, { status: 401 });
      }
      return new Response(JSON.stringify({ saved: true }), { status: 201 });
    });

    vi.stubGlobal("fetch", fetchMock);

    const req = new Request("http://localhost:3000/api/cvs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "CV v2" })
    });

    const res = await apiFetch(req);
    expect(res.status).toBe(201);
    expect(seenBodies).toEqual(['{"title":"CV v2"}', '{"title":"CV v2"}']);
  });

  it("refreshes and retries protected /api/auth/me while skipping non-refreshable auth endpoints", async () => {
    let meAttempts = 0;
    let refreshCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === "/api/auth/refresh") {
        refreshCalls++;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url === "/api/auth/me") {
        meAttempts++;
        if (meAttempts === 1) {
          return new Response(null, { status: 401 });
        }
        return new Response(JSON.stringify({ user: { id: "usr_1" } }), { status: 200 });
      }
      return new Response(null, { status: 401 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const meRes = await apiFetch("/api/auth/me");
    expect(meRes.status).toBe(200);
    expect(refreshCalls).toBe(1);

    const loginRes = await apiFetch("/api/auth/login", { method: "POST" });
    expect(loginRes.status).toBe(401);
    expect(refreshCalls).toBe(1);
  });

  it("returns original 401 and resets inFlightRefresh when refresh fails or throws", async () => {
    let refreshAttempt = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === "/api/auth/refresh") {
        refreshAttempt++;
        if (refreshAttempt === 1) {
          return new Response(null, { status: 401 });
        }
        if (refreshAttempt === 2) {
          throw new Error("Network down");
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (refreshAttempt < 3) {
        return new Response(null, { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    // 1. Refresh returns 401 -> returns original 401 and clears inFlightRefresh
    const first = await apiFetch("/api/cvs");
    expect(first.status).toBe(401);

    // 2. Refresh rejects with network error -> gracefully returns 401 and resets inFlightRefresh
    const second = await apiFetch("/api/cvs");
    expect(second.status).toBe(401);

    // 3. Subsequent call recovers cleanly once refresh succeeds
    const third = await apiFetch("/api/cvs");
    expect(third.status).toBe(200);
    expect(refreshAttempt).toBe(3);
  });
});

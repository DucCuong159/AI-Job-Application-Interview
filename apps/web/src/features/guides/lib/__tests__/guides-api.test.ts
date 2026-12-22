import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchPublicGuideBySlug,
  fetchPublicGuides,
  fetchPublicGuideSlugs,
} from "../guides-api";

describe("guides-api", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_ACCESS_SECRET", "test-secret-with-at-least-32-characters-12345");
    vi.stubEnv("API_INTERNAL_URL", "http://localhost:4000");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("returns guides on 200 and throws on non-ok list response", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          guides: [{ id: "g1", slug: "sales-b2b", title: "Sales Guide" }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const guides = await fetchPublicGuides();
    expect(guides).toHaveLength(1);
    expect(guides[0]?.slug).toBe("sales-b2b");

    fetchMock.mockResolvedValueOnce(new Response("error", { status: 500 }));
    await expect(fetchPublicGuides()).rejects.toThrow(/500/);
  });

  it("returns null on invalid slug, 400, or 404 and throws on 500 for guide detail", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("bad request", { status: 400 }))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockResolvedValueOnce(new Response("server err", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await fetchPublicGuideBySlug("INVALID SLUG!")).toBeNull();
    expect(await fetchPublicGuideBySlug("a".repeat(161))).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    expect(await fetchPublicGuideBySlug("edge-400")).toBeNull();
    expect(await fetchPublicGuideBySlug("missing")).toBeNull();
    await expect(fetchPublicGuideBySlug("broken")).rejects.toThrow(/500/);
  });

  it("returns empty array for slugs when API is offline during build", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    expect(await fetchPublicGuideSlugs()).toEqual([]);
  });
});

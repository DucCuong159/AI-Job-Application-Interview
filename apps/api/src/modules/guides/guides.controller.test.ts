import { BadRequestException, HttpException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { GuidesController } from "./guides.controller";
import { GuidesServiceError, type GuidesService } from "./guides.service";

describe("GuidesController", () => {
  it("delegates list, listSlugs, and getBySlug cleanly", async () => {
    const service = {
      list: vi.fn().mockResolvedValue([{ slug: "sales-b2b" }]),
      listSlugs: vi.fn().mockResolvedValue([{ slug: "sales-b2b", updatedAt: "2026-12-22T00:00:00.000Z" }]),
      getBySlug: vi.fn().mockResolvedValue({ slug: "sales-b2b", title: "Sales Guide" }),
    } as unknown as GuidesService;

    const controller = new GuidesController(service);

    expect(await controller.list({ industry: "SALES" })).toEqual({
      guides: [{ slug: "sales-b2b" }],
    });
    expect(await controller.listSlugs()).toEqual({
      slugs: [{ slug: "sales-b2b", updatedAt: "2026-12-22T00:00:00.000Z" }],
    });
    expect(await controller.getBySlug("sales-b2b")).toEqual({
      guide: { slug: "sales-b2b", title: "Sales Guide" },
    });
  });

  it("rejects invalid or oversized slug format with 400", async () => {
    const controller = new GuidesController({} as GuidesService);
    await expect(controller.getBySlug("INVALID SLUG!")).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(controller.getBySlug("a".repeat(161))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("maps GuidesServiceError to HttpException preserving status code", async () => {
    const service = {
      getBySlug: vi
        .fn()
        .mockRejectedValue(
          new GuidesServiceError("GUIDE_NOT_FOUND", "Interview guide not found", 404),
        ),
    } as unknown as GuidesService;

    const controller = new GuidesController(service);
    await expect(controller.getBySlug("missing-slug")).rejects.toSatisfy((err: unknown) => {
      return err instanceof HttpException && err.getStatus() === 404;
    });
  });

  it("declares GET slugs before GET :slug to avoid path shadowing", () => {
    const keys = Object.getOwnPropertyNames(GuidesController.prototype);
    expect(keys.indexOf("listSlugs")).toBeGreaterThan(-1);
    expect(keys.indexOf("listSlugs")).toBeLessThan(keys.indexOf("getBySlug"));
  });
});

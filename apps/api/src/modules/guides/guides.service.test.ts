import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../prisma/prisma.service";
import { GuidesService } from "./guides.service";

const validContent = {
  keyConcepts: [{ title: "Concept 1", explanation: "Explanation 1" }],
  commonQuestions: [
    {
      question: "Question 1?",
      whatInterviewerTests: "Depth",
      strongAnswerOutline: "Outline",
      commonPitfall: "Pitfall",
    },
  ],
  redFlags: ["Red flag 1"],
  checklist: ["Checklist 1"],
};

describe("GuidesService", () => {
  it("lists guides with optional industry, language, and search filters", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "g_1",
        slug: "software-engineering-frontend-system-design",
        industry: "SOFTWARE_ENGINEERING",
        language: "VI",
        title: "Frontend Guide",
        summary: "React and perf",
        readingTimeMin: 10,
        updatedAt: now,
      },
    ]);
    const prisma = { guideTopic: { findMany } } as unknown as PrismaService;
    const service = new GuidesService(prisma);

    const guides = await service.list({
      industry: "SOFTWARE_ENGINEERING",
      language: "VI",
      q: "React",
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          industry: "SOFTWARE_ENGINEERING",
          language: "VI",
          OR: [
            { title: { contains: "React", mode: "insensitive" } },
            { summary: { contains: "React", mode: "insensitive" } },
          ],
        },
      }),
    );
    expect(guides).toEqual([
      {
        id: "g_1",
        slug: "software-engineering-frontend-system-design",
        industry: "SOFTWARE_ENGINEERING",
        language: "VI",
        title: "Frontend Guide",
        summary: "React and perf",
        readingTimeMin: 10,
        updatedAt: now.toISOString(),
      },
    ]);
  });

  it("lists guide slugs for ISR and sitemap", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const prisma = {
      guideTopic: {
        findMany: vi.fn().mockResolvedValue([{ slug: "sales-b2b", updatedAt: now }]),
      },
    } as unknown as PrismaService;
    const service = new GuidesService(prisma);

    expect(await service.listSlugs()).toEqual([
      { slug: "sales-b2b", updatedAt: now.toISOString() },
    ]);
  });

  it("returns parsed guide detail by slug", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const prisma = {
      guideTopic: {
        findUnique: vi.fn().mockResolvedValue({
          id: "g_1",
          slug: "marketing-growth",
          industry: "MARKETING",
          language: "VI",
          title: "Marketing Guide",
          summary: "Funnel summary",
          seoTitle: "SEO Title",
          seoDescription: "SEO Desc",
          readingTimeMin: 8,
          contentJson: validContent,
          updatedAt: now,
        }),
      },
    } as unknown as PrismaService;
    const service = new GuidesService(prisma);

    const detail = await service.getBySlug("marketing-growth");
    expect(detail.keyConcepts).toEqual(validContent.keyConcepts);
    expect(detail.seoTitle).toBe("SEO Title");
  });

  it("throws 404 GUIDE_NOT_FOUND when missing or contentJson is invalid", async () => {
    const prismaMissing = {
      guideTopic: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    await expect(new GuidesService(prismaMissing).getBySlug("missing")).rejects.toMatchObject({
      code: "GUIDE_NOT_FOUND",
      statusCode: 404,
    });

    const prismaCorrupt = {
      guideTopic: {
        findUnique: vi.fn().mockResolvedValue({
          id: "g_bad",
          slug: "corrupt-guide",
          industry: "HR",
          language: "VI",
          title: "Bad",
          summary: "Bad",
          seoTitle: "Bad",
          seoDescription: "Bad",
          readingTimeMin: 5,
          contentJson: { broken: true },
          updatedAt: new Date(),
        }),
      },
    } as unknown as PrismaService;
    await expect(new GuidesService(prismaCorrupt).getBySlug("corrupt-guide")).rejects.toMatchObject({
      code: "GUIDE_NOT_FOUND",
      statusCode: 404,
    });
  });
});

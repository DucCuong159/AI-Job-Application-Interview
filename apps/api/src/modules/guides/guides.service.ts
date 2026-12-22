import { Inject, Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  guideContentSchema,
  type GuideListQueryInput,
  type GuideSlugEntryDto,
  type GuideTopicDetailDto,
  type GuideTopicSummaryDto,
} from "@career-os/shared";
import { PrismaService } from "../prisma/prisma.service";

export class GuidesServiceError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = "GuidesServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

@Injectable()
export class GuidesService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
  ) {}

  async list(query: GuideListQueryInput = {}): Promise<GuideTopicSummaryDto[]> {
    const where: Prisma.GuideTopicWhereInput = {};

    if (query.industry) {
      where.industry = query.industry;
    }
    if (query.language) {
      where.language = query.language;
    }
    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: "insensitive" } },
        { summary: { contains: query.q, mode: "insensitive" } },
      ];
    }

    const rows = await this.prisma.guideTopic.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }],
      select: {
        id: true,
        slug: true,
        industry: true,
        language: true,
        title: true,
        summary: true,
        readingTimeMin: true,
        updatedAt: true,
      },
    });

    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      industry: row.industry,
      language: row.language,
      title: row.title,
      summary: row.summary,
      readingTimeMin: row.readingTimeMin,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async listSlugs(): Promise<GuideSlugEntryDto[]> {
    const rows = await this.prisma.guideTopic.findMany({
      orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }],
      select: {
        slug: true,
        updatedAt: true,
      },
    });

    return rows.map((row) => ({
      slug: row.slug,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getBySlug(slug: string): Promise<GuideTopicDetailDto> {
    const row = await this.prisma.guideTopic.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        industry: true,
        language: true,
        title: true,
        summary: true,
        seoTitle: true,
        seoDescription: true,
        readingTimeMin: true,
        contentJson: true,
        updatedAt: true,
      },
    });

    if (!row) {
      throw new GuidesServiceError("GUIDE_NOT_FOUND", "Interview guide not found", 404);
    }

    const parsedContent = guideContentSchema.safeParse(row.contentJson);
    if (!parsedContent.success) {
      throw new GuidesServiceError("GUIDE_NOT_FOUND", "Interview guide not found", 404);
    }

    return {
      id: row.id,
      slug: row.slug,
      industry: row.industry,
      language: row.language,
      title: row.title,
      summary: row.summary,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      readingTimeMin: row.readingTimeMin,
      keyConcepts: parsedContent.data.keyConcepts,
      commonQuestions: parsedContent.data.commonQuestions,
      redFlags: parsedContent.data.redFlags,
      checklist: parsedContent.data.checklist,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

import {
  BadRequestException,
  Controller,
  Get,
  Header,
  HttpException,
  Inject,
  Param,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  GUIDE_SLUG_PATTERN,
  guideListQuerySchema,
  type GuideListQueryInput,
} from "@career-os/shared";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { GuidesService, GuidesServiceError } from "./guides.service";

@Controller("guides")
@UseGuards(RedisRateLimitGuard)
@RateLimit({ limit: 120, windowSec: 60, prefix: "guides" })
export class GuidesController {
  constructor(
    @Inject(GuidesService)
    private readonly guidesService: GuidesService,
  ) {}

  @Get()
  @Header("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")
  async list(
    @Query(new ZodValidationPipe(guideListQuerySchema, "Invalid guide query"))
    query: GuideListQueryInput,
  ) {
    const guides = await this.guidesService.list(query);
    return { guides };
  }

  @Get("slugs")
  @Header("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")
  async listSlugs() {
    const slugs = await this.guidesService.listSlugs();
    return { slugs };
  }

  @Get(":slug")
  @Header("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")
  async getBySlug(@Param("slug") rawSlug: string) {
    const slug = rawSlug.trim();
    if (slug.length > 160 || !GUIDE_SLUG_PATTERN.test(slug)) {
      throw new BadRequestException({
        error: {
          code: "INVALID_GUIDE_SLUG",
          message: "Invalid guide slug format.",
        },
      });
    }

    try {
      const guide = await this.guidesService.getBySlug(slug);
      return { guide };
    } catch (error) {
      if (error instanceof GuidesServiceError) {
        throw new HttpException(
          { error: { code: error.code, message: error.message } },
          error.statusCode,
        );
      }
      throw error;
    }
  }
}

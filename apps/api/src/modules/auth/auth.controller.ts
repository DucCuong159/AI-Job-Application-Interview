import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from "@career-os/shared";
import type { Request, Response } from "express";
import {
  CurrentUser,
  type AuthenticatedUserContext,
} from "../../common/decorators/current-user.decorator";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { getApiEnv } from "../../config/env";
import { PrismaService } from "../prisma/prisma.service";
import {
  AuthError,
  loginUser,
  logoutUser,
  registerUser,
  rotateRefreshToken,
  type AuthDbClient,
  type AuthSecrets,
} from "./auth-service";
import {
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  setAuthCookies,
} from "./cookies";
import { sanitizeNextPath } from "./sanitize-next";

export const AUTH_DB_TOKEN = Symbol("AUTH_DB_TOKEN");

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(AUTH_DB_TOKEN) private readonly authDb: AuthDbClient,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  private getSecrets(): AuthSecrets {
    const env = getApiEnv();
    return {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
    };
  }

  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(RedisRateLimitGuard)
  @RateLimit({ limit: 10, windowSec: 60, prefix: "auth" })
  async register(
    @Body(new ZodValidationPipe(registerSchema, "Invalid registration input"))
    body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await registerUser(this.authDb, body, this.getSecrets());
    setAuthCookies(res, session.tokens);
    return { user: session.user };
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @UseGuards(RedisRateLimitGuard)
  @RateLimit({ limit: 10, windowSec: 60, prefix: "auth" })
  async login(
    @Body(new ZodValidationPipe(loginSchema, "Invalid login input"))
    body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await loginUser(this.authDb, body, this.getSecrets());
    setAuthCookies(res, session.tokens);
    return { user: session.user };
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  async refreshPost(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!rawRefresh) {
      clearAuthCookies(res);
      throw new AuthError(
        "INVALID_REFRESH_TOKEN",
        401,
        "Missing refresh token cookie",
      );
    }

    try {
      const session = await rotateRefreshToken(
        this.authDb,
        rawRefresh,
        this.getSecrets(),
      );
      setAuthCookies(res, session.tokens);
      return { user: session.user };
    } catch (error: unknown) {
      if (error instanceof AuthError && error.code !== "CONCURRENT_REFRESH") {
        clearAuthCookies(res);
      }
      throw error;
    }
  }

  @Get("refresh")
  async refreshGet(
    @Query("next") nextQuery: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const safeNext = sanitizeNextPath(nextQuery);
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;

    if (!rawRefresh) {
      clearAuthCookies(res);
      res.redirect(303, `/login?next=${encodeURIComponent(safeNext)}`);
      return;
    }

    try {
      const session = await rotateRefreshToken(
        this.authDb,
        rawRefresh,
        this.getSecrets(),
      );
      setAuthCookies(res, session.tokens);
      res.redirect(303, safeNext);
    } catch (error: unknown) {
      if (error instanceof AuthError && error.code === "CONCURRENT_REFRESH") {
        res.redirect(303, safeNext);
        return;
      }
      clearAuthCookies(res);
      res.redirect(303, `/login?next=${encodeURIComponent(safeNext)}`);
    }
  }

  @Post("logout")
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await logoutUser(this.authDb, rawRefresh);
    clearAuthCookies(res);
    return { ok: true };
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: AuthenticatedUserContext) {
    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { id: true, email: true, name: true },
    });
    if (!dbUser) {
      throw new AuthError("INVALID_CREDENTIALS", 404, "User account not found");
    }
    return { user: dbUser };
  }
}

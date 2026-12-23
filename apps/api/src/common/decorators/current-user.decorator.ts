import { createParamDecorator, type ExecutionContext } from "@nestjs/common";

export interface AuthenticatedUserContext {
  userId: string;
  email: string;
  name: string;
}

export interface RequestWithUser {
  user?: AuthenticatedUserContext;
  cookies?: Record<string, string | undefined>;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  method: string;
  originalUrl?: string;
  url?: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUserContext => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    if (!request.user) {
      throw new Error("CurrentUser used on an unauthenticated route");
    }
    return request.user;
  },
);

export const OptionalCurrentUser = createParamDecorator(
  (
    _data: unknown,
    ctx: ExecutionContext,
  ): AuthenticatedUserContext | undefined => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    return request.user;
  },
);

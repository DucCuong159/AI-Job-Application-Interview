import {
  type ArgumentsHost,
  type ExceptionFilter,
  Catch,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Response } from "express";

interface DomainErrorShape {
  statusCode: number;
  code: string;
  message: string;
}

function isDomainErrorShape(error: unknown): error is DomainErrorShape {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as Partial<DomainErrorShape>;
  return (
    typeof candidate.statusCode === "number" &&
    typeof candidate.code === "string" &&
    typeof candidate.message === "string"
  );
}

function isPrismaCode(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  return (error as { code?: unknown }).code === code;
}

function isMalformedJsonSyntaxError(error: unknown): boolean {
  if (!(error instanceof SyntaxError)) return false;
  const record = error as SyntaxError & {
    status?: unknown;
    statusCode?: unknown;
    type?: unknown;
  };
  return (
    record.type === "entity.parse.failed" ||
    record.status === 400 ||
    record.statusCode === 400
  );
}

function isMulterFileTooLargeError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const record = error as { name?: unknown; code?: unknown };
  return (
    (record.name === "MulterError" && record.code === "LIMIT_FILE_SIZE") ||
    record.code === "LIMIT_FILE_SIZE"
  );
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    response.setHeader("Cache-Control", "no-store");

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      if (
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof (body as { error?: unknown }).error === "object" &&
        (body as { error?: unknown }).error !== null
      ) {
        response.status(status).json(body);
        return;
      }

      if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
        response.status(status).json({
          error: {
            code: "FILE_TOO_LARGE",
            message: "File size exceeds the 5MB limit.",
          },
        });
        return;
      }

      const rawMessage =
        typeof body === "string"
          ? body
          : typeof body === "object" && body !== null && "message" in body
            ? String((body as { message?: unknown }).message)
            : exception.message;

      response.status(status).json({
        error: {
          code: `HTTP_${status}`,
          message: rawMessage,
        },
      });
      return;
    }

    if (isMalformedJsonSyntaxError(exception)) {
      response.status(HttpStatus.BAD_REQUEST).json({
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON",
        },
      });
      return;
    }

    if (isMulterFileTooLargeError(exception)) {
      response.status(HttpStatus.PAYLOAD_TOO_LARGE).json({
        error: {
          code: "FILE_TOO_LARGE",
          message: "File size exceeds the 5MB limit.",
        },
      });
      return;
    }

    if (isPrismaCode(exception, "P2003")) {
      response.status(HttpStatus.UNAUTHORIZED).json({
        error: {
          code: "UNAUTHORIZED",
          message: "User account no longer exists",
        },
      });
      return;
    }

    if (isPrismaCode(exception, "P2025")) {
      response.status(HttpStatus.NOT_FOUND).json({
        error: {
          code: "APPLICATION_NOT_FOUND",
          message: "Requested resource was not found",
        },
      });
      return;
    }

    if (isDomainErrorShape(exception)) {
      response.status(exception.statusCode).json({
        error: {
          code: exception.code,
          message: exception.message,
        },
      });
      return;
    }

    console.error("[apps/api] Unhandled exception", exception);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    });
  }
}

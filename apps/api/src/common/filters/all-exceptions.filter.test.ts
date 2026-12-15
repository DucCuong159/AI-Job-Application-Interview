import {
  BadRequestException,
  PayloadTooLargeException,
  type ArgumentsHost
} from "@nestjs/common";
import type { Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { AuthError } from "../../modules/auth/auth-service";
import { CvParseError } from "../../modules/scans/cv-parser";
import { ScannerServiceError } from "../../modules/scans/scanner-db";
import { AllExceptionsFilter } from "./all-exceptions.filter";

function createMockHost() {
  const headers = new Map<string, string>();
  let statusCode = 0;
  let jsonBody: unknown = undefined;

  const response = {
    setHeader: vi.fn((k: string, v: string) => {
      headers.set(k.toLowerCase(), v);
    }),
    status: vi.fn((code: number) => {
      statusCode = code;
      return response;
    }),
    json: vi.fn((body: unknown) => {
      jsonBody = body;
      return response;
    })
  } as unknown as Response;

  const host = {
    switchToHttp: () => ({
      getResponse: () => response
    })
  } as unknown as ArgumentsHost;

  return {
    host,
    headers,
    getStatus: () => statusCode,
    getBody: () => jsonBody
  };
}

describe("AllExceptionsFilter", () => {
  const filter = new AllExceptionsFilter();

  it("maps malformed JSON SyntaxError from express.json to 400 INVALID_JSON", () => {
    const ctx = createMockHost();
    const syntaxErr = Object.assign(new SyntaxError("Unexpected token } in JSON"), {
      status: 400,
      type: "entity.parse.failed"
    });

    filter.catch(syntaxErr, ctx.host);

    expect(ctx.getStatus()).toBe(400);
    expect(ctx.headers.get("cache-control")).toBe("no-store");
    expect(ctx.getBody()).toEqual({
      error: { code: "INVALID_JSON", message: "Request body must be valid JSON" }
    });
  });

  it("maps Multer LIMIT_FILE_SIZE and PayloadTooLargeException to 413 FILE_TOO_LARGE", () => {
    const multerCtx = createMockHost();
    const multerErr = Object.assign(new Error("File too large"), {
      name: "MulterError",
      code: "LIMIT_FILE_SIZE"
    });
    filter.catch(multerErr, multerCtx.host);
    expect(multerCtx.getStatus()).toBe(413);
    expect(multerCtx.getBody()).toEqual({
      error: { code: "FILE_TOO_LARGE", message: "File size exceeds the 5MB limit." }
    });

    const httpCtx = createMockHost();
    filter.catch(new PayloadTooLargeException(), httpCtx.host);
    expect(httpCtx.getStatus()).toBe(413);
    expect(httpCtx.getBody()).toEqual({
      error: { code: "FILE_TOO_LARGE", message: "File size exceeds the 5MB limit." }
    });
  });

  it("maps Prisma P2003 to 401 and P2025 to 404", () => {
    const p2003Ctx = createMockHost();
    filter.catch(Object.assign(new Error("FK"), { code: "P2003" }), p2003Ctx.host);
    expect(p2003Ctx.getStatus()).toBe(401);
    expect(p2003Ctx.getBody()).toMatchObject({ error: { code: "UNAUTHORIZED" } });

    const p2025Ctx = createMockHost();
    filter.catch(Object.assign(new Error("Missing"), { code: "P2025" }), p2025Ctx.host);
    expect(p2025Ctx.getStatus()).toBe(404);
    expect(p2025Ctx.getBody()).toMatchObject({ error: { code: "APPLICATION_NOT_FOUND" } });
  });

  it("preserves domain errors and guards against error: null on HttpException", () => {
    const authCtx = createMockHost();
    filter.catch(new AuthError("TOKEN_REUSE_DETECTED", 401, "Reuse"), authCtx.host);
    expect(authCtx.getStatus()).toBe(401);
    expect(authCtx.getBody()).toEqual({
      error: { code: "TOKEN_REUSE_DETECTED", message: "Reuse" }
    });

    const cvCtx = createMockHost();
    filter.catch(new CvParseError("CV_TEXT_TOO_SHORT", 422, "Too short"), cvCtx.host);
    expect(cvCtx.getStatus()).toBe(422);
    expect(cvCtx.getBody()).toEqual({
      error: { code: "CV_TEXT_TOO_SHORT", message: "Too short" }
    });

    const scannerCtx = createMockHost();
    filter.catch(new ScannerServiceError("Not found", 404, "APPLICATION_NOT_FOUND"), scannerCtx.host);
    expect(scannerCtx.getStatus()).toBe(404);

    const nullErrPropCtx = createMockHost();
    filter.catch(new BadRequestException({ error: null, message: "Bad payload" }), nullErrPropCtx.host);
    expect(nullErrPropCtx.getStatus()).toBe(400);
    expect(nullErrPropCtx.getBody()).toEqual({
      error: { code: "HTTP_400", message: "Bad payload" }
    });
  });
});

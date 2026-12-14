import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  CV_MAX_FILE_BYTES,
  INDUSTRIES,
  JD_MAX_CHARS,
  JD_MIN_CHARS,
  createScanSchema,
  generateCoverLetterSchema,
  generateEmailSchema,
  updateCoverLetterDraftSchema,
  updateEmailDraftSchema,
  updateScanDraftSchema,
  type IndustryType,
} from "@career-os/shared";
import {
  AuthRequiredError,
  isMissingUserForeignKeyError,
  requireUser,
  type AuthenticatedUser,
} from "@/features/auth/server/require-user";
import {
  CvParseError,
  parseCvInput,
  stripNullBytes,
  type CvParseInput,
  type CvParseResult,
} from "./cv-parser";
import type { ScanService } from "./scan-service";
import { ScannerServiceError } from "./scanner-db";

export interface ScannerHandlerDeps {
  scanService: ScanService;
  authenticate?: (request: NextRequest) => Promise<AuthenticatedUser>;
  parseCv?: (input: CvParseInput) => Promise<CvParseResult>;
}

const jdTextSchema = z
  .string()
  .trim()
  .min(
    JD_MIN_CHARS,
    `Job description must be at least ${JD_MIN_CHARS} characters`,
  )
  .max(
    JD_MAX_CHARS,
    `Job description must not exceed ${JD_MAX_CHARS} characters`,
  );

const multipartScanMetaSchema = z.object({
  companyName: z
    .string()
    .trim()
    .max(120, "Company name is too long")
    .optional(),
  jobTitle: z.string().trim().max(120, "Job title is too long").optional(),
  industry: z.enum(INDUSTRIES).optional(),
});

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function errorResponse(
  status: number,
  code: string,
  message: string,
): NextResponse {
  return noStore(NextResponse.json({ error: { code, message } }, { status }));
}

async function readJsonSafely(
  request: NextRequest,
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

async function authenticateRequest(
  request: NextRequest,
  deps: ScannerHandlerDeps,
): Promise<AuthenticatedUser> {
  const authFn = deps.authenticate ?? ((req: NextRequest) => requireUser(req));
  return authFn(request);
}

function mapKnownError(error: unknown): NextResponse | null {
  if (error instanceof AuthRequiredError) {
    return errorResponse(error.statusCode, error.code, error.message);
  }
  if (isMissingUserForeignKeyError(error)) {
    return errorResponse(401, "UNAUTHORIZED", "User account no longer exists");
  }
  if (error instanceof CvParseError) {
    return errorResponse(error.statusCode, error.code, error.message);
  }
  if (error instanceof ScannerServiceError) {
    return errorResponse(error.statusCode, error.code, error.message);
  }
  return null;
}

function optionalFormString(
  value: FormDataEntryValue | null,
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const clean = stripNullBytes(value).trim();
  return clean.length > 0 ? clean : undefined;
}

async function parseUploadedPdfFile(
  fileEntry: File,
  fallbackName: string,
  parseFn: (input: CvParseInput) => Promise<CvParseResult>,
): Promise<string> {
  const cleanFileName = stripNullBytes(fileEntry.name).trim() || fallbackName;
  const arrayBuffer = await fileEntry.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const parsed = await parseFn({
    buffer,
    fileName: cleanFileName,
    mimeType: fileEntry.type,
  });
  return stripNullBytes(parsed.text);
}

export async function handleCreateScan(
  request: NextRequest,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  try {
    const { userId } = await authenticateRequest(request, deps);
    const parseFn = deps.parseCv ?? parseCvInput;
    const contentType = request.headers.get("content-type") ?? "";

    let scanInput: {
      cvText: string;
      jdText: string;
      companyName?: string;
      jobTitle?: string;
      industry?: IndustryType;
    };

    if (contentType.toLowerCase().includes("multipart/form-data")) {
      const contentLengthHeader = request.headers.get("content-length");
      if (contentLengthHeader !== null) {
        const contentLength = Number(contentLengthHeader);
        if (
          Number.isFinite(contentLength) &&
          contentLength > CV_MAX_FILE_BYTES * 2 + 524_288
        ) {
          return errorResponse(
            413,
            "FILE_TOO_LARGE",
            "Uploaded payload exceeds the 10MB combined limit",
          );
        }
      }

      const formData = await request.formData();
      const metaValidation = multipartScanMetaSchema.safeParse({
        companyName: optionalFormString(formData.get("companyName")),
        jobTitle: optionalFormString(formData.get("jobTitle")),
        industry: optionalFormString(formData.get("industry")),
      });
      if (!metaValidation.success) {
        return errorResponse(
          400,
          "VALIDATION_ERROR",
          metaValidation.error.issues[0]?.message ?? "Invalid scan input",
        );
      }

      const fileEntry = formData.get("file");
      const cvTextEntry = formData.get("cvText");
      let resolvedCvText: string;

      if (fileEntry instanceof File) {
        resolvedCvText = await parseUploadedPdfFile(
          fileEntry,
          "cv-upload.pdf",
          parseFn,
        );
      } else if (typeof cvTextEntry === "string" && cvTextEntry.trim().length > 0) {
        const cvValidation = updateScanDraftSchema.safeParse({ cvText: cvTextEntry });
        if (!cvValidation.success) {
          return errorResponse(
            400,
            "VALIDATION_ERROR",
            cvValidation.error.issues[0]?.message ?? "Invalid CV text input",
          );
        }
        const parsedCv = await parseFn({ rawText: cvValidation.data.cvText });
        resolvedCvText = stripNullBytes(parsedCv.text);
      } else {
        return errorResponse(
          400,
          "MISSING_FILE",
          "A PDF CV file (.pdf) or CV text is required",
        );
      }

      const jdFileEntry = formData.get("jdFile");
      const jdTextEntry = formData.get("jdText");
      let rawJdText: string;

      if (jdFileEntry instanceof File) {
        rawJdText = await parseUploadedPdfFile(
          jdFileEntry,
          "jd-upload.pdf",
          parseFn,
        );
      } else if (typeof jdTextEntry === "string" && jdTextEntry.trim().length > 0) {
        rawJdText = stripNullBytes(jdTextEntry);
      } else {
        return errorResponse(
          400,
          "VALIDATION_ERROR",
          "A Job Description text or PDF (.pdf) file is required",
        );
      }

      const jdValidation = jdTextSchema.safeParse(rawJdText);
      if (!jdValidation.success) {
        return errorResponse(
          400,
          "VALIDATION_ERROR",
          jdValidation.error.issues[0]?.message ?? "Invalid Job Description input",
        );
      }

      scanInput = {
        cvText: resolvedCvText,
        jdText: jdValidation.data,
        companyName: metaValidation.data.companyName,
        jobTitle: metaValidation.data.jobTitle,
        industry: metaValidation.data.industry,
      };
    } else {
      const body = await readJsonSafely(request);
      if (!body.ok) {
        return errorResponse(
          400,
          "INVALID_JSON",
          "Request body must be valid JSON",
        );
      }

      const validated = createScanSchema.safeParse(body.data);
      if (!validated.success) {
        return errorResponse(
          400,
          "VALIDATION_ERROR",
          validated.error.issues[0]?.message ?? "Invalid scan input",
        );
      }

      const parsed = await parseFn({ rawText: validated.data.cvText });
      scanInput = {
        cvText: stripNullBytes(parsed.text),
        jdText: validated.data.jdText,
        companyName: validated.data.companyName || undefined,
        jobTitle: validated.data.jobTitle || undefined,
        industry: validated.data.industry,
      };
    }

    try {
      const application = await deps.scanService.createScan(userId, scanInput);
      return noStore(NextResponse.json({ application }, { status: 201 }));
    } catch (error: unknown) {
      const mapped = mapKnownError(error);
      if (mapped) return mapped;
      return errorResponse(
        502,
        "AI_PROVIDER_ERROR",
        "AI analysis provider failed. Please try again.",
      );
    }
  } catch (error: unknown) {
    const mapped = mapKnownError(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function handleGetScan(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  try {
    const { userId } = await authenticateRequest(request, deps);
    const application = await deps.scanService.getScanDetail(
      userId,
      applicationId,
    );
    return noStore(NextResponse.json({ application }, { status: 200 }));
  } catch (error: unknown) {
    const mapped = mapKnownError(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function handleUpdateScanDraft(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  try {
    const { userId } = await authenticateRequest(request, deps);
    const body = await readJsonSafely(request);
    if (!body.ok) {
      return errorResponse(
        400,
        "INVALID_JSON",
        "Request body must be valid JSON",
      );
    }

    const validated = updateScanDraftSchema.safeParse(body.data);
    if (!validated.success) {
      return errorResponse(
        400,
        "VALIDATION_ERROR",
        validated.error.issues[0]?.message ?? "Invalid draft input",
      );
    }

    const application = await deps.scanService.saveDraft(
      userId,
      applicationId,
      {
        cvText: stripNullBytes(validated.data.cvText),
      },
    );
    return noStore(NextResponse.json({ application }, { status: 200 }));
  } catch (error: unknown) {
    const mapped = mapKnownError(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function handleRescan(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  try {
    const { userId } = await authenticateRequest(request, deps);
    const body = await readJsonSafely(request);
    if (!body.ok) {
      return errorResponse(
        400,
        "INVALID_JSON",
        "Request body must be valid JSON",
      );
    }

    const validated = updateScanDraftSchema.safeParse(body.data);
    if (!validated.success) {
      return errorResponse(
        400,
        "VALIDATION_ERROR",
        validated.error.issues[0]?.message ?? "Invalid rescan input",
      );
    }

    try {
      const application = await deps.scanService.rescanApplication(
        userId,
        applicationId,
        { cvText: stripNullBytes(validated.data.cvText) },
      );
      return noStore(NextResponse.json({ application }, { status: 200 }));
    } catch (error: unknown) {
      const mapped = mapKnownError(error);
      if (mapped) return mapped;
      return errorResponse(
        502,
        "AI_PROVIDER_ERROR",
        "AI analysis provider failed. Please try again.",
      );
    }
  } catch (error: unknown) {
    const mapped = mapKnownError(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function handleDeleteScan(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  try {
    const { userId } = await authenticateRequest(request, deps);
    await deps.scanService.deleteApplication(userId, applicationId);
    return noStore(new NextResponse(null, { status: 204 }));
  } catch (error: unknown) {
    const mapped = mapKnownError(error);
    if (mapped) return mapped;
    throw error;
  }
}

async function handleOutreachJsonRequest<TData, TResult>(
  request: NextRequest,
  deps: ScannerHandlerDeps,
  schema: {
    safeParse: (
      data: unknown,
    ) =>
      | { success: true; data: TData }
      | { success: false; error: { issues: Array<{ message?: string }> } };
  },
  invalidMessage: string,
  unexpectedFailure: { code: string; message: string; status: number } | null,
  run: (userId: string, data: TData) => Promise<TResult>,
): Promise<NextResponse> {
  try {
    const { userId } = await authenticateRequest(request, deps);
    const body = await readJsonSafely(request);
    if (!body.ok) {
      return errorResponse(
        400,
        "INVALID_JSON",
        "Request body must be valid JSON",
      );
    }

    const validated = schema.safeParse(body.data);
    if (!validated.success) {
      return errorResponse(
        400,
        "VALIDATION_ERROR",
        validated.error.issues[0]?.message ?? invalidMessage,
      );
    }

    try {
      const result = await run(userId, validated.data);
      return noStore(NextResponse.json(result, { status: 200 }));
    } catch (error: unknown) {
      const mapped = mapKnownError(error);
      if (mapped) return mapped;
      if (unexpectedFailure) {
        return errorResponse(
          unexpectedFailure.status,
          unexpectedFailure.code,
          unexpectedFailure.message,
        );
      }
      throw error;
    }
  } catch (error: unknown) {
    const mapped = mapKnownError(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function handleGenerateEmail(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  return handleOutreachJsonRequest(
    request,
    deps,
    generateEmailSchema,
    "Invalid email generation request",
    {
      status: 502,
      code: "AI_PROVIDER_ERROR",
      message: "AI email generator failed. Please try again.",
    },
    (userId, data) =>
      deps.scanService.generateEmail(userId, applicationId, data.language),
  );
}

export async function handleGenerateCoverLetter(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  return handleOutreachJsonRequest(
    request,
    deps,
    generateCoverLetterSchema,
    "Invalid cover letter generation request",
    {
      status: 502,
      code: "AI_PROVIDER_ERROR",
      message: "AI cover letter generator failed. Please try again.",
    },
    (userId, data) =>
      deps.scanService.generateCoverLetter(userId, applicationId, data.language),
  );
}

export async function handleUpdateEmailDraft(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  return handleOutreachJsonRequest(
    request,
    deps,
    updateEmailDraftSchema,
    "Invalid email draft input",
    null,
    (userId, data) =>
      deps.scanService.saveEmailDraft(userId, applicationId, {
        ...data,
        recipientEmail: data.recipientEmail
          ? stripNullBytes(data.recipientEmail)
          : undefined,
        subject: stripNullBytes(data.subject),
        body: stripNullBytes(data.body),
      }),
  );
}

export async function handleUpdateCoverLetterDraft(
  request: NextRequest,
  applicationId: string,
  deps: ScannerHandlerDeps,
): Promise<NextResponse> {
  return handleOutreachJsonRequest(
    request,
    deps,
    updateCoverLetterDraftSchema,
    "Invalid cover letter draft input",
    null,
    (userId, data) =>
      deps.scanService.saveCoverLetterDraft(userId, applicationId, {
        ...data,
        content: stripNullBytes(data.content),
      }),
  );
}

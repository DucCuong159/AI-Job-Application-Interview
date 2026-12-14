import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { requireUser } from "@/features/auth/server/require-user";
import { CvParseError } from "@/features/scanner/server/cv-parser";
import type { ScanService } from "@/features/scanner/server/scan-service";
import { ScannerServiceError } from "@/features/scanner/server/scanner-db";
import {
  handleCreateScan,
  handleDeleteScan,
  handleGenerateCoverLetter,
  handleGetScan,
  handleRescan,
  handleUpdateCoverLetterDraft,
  handleUpdateEmailDraft,
  handleUpdateScanDraft,
  type ScannerHandlerDeps
} from "@/features/scanner/server/scanner-handlers";
import { ACCESS_COOKIE_NAME } from "@/lib/cookies";
import { signAccessToken } from "@/lib/jwt";

const TEST_SECRET = "test-access-secret-with-at-least-32-characters";

function createMockApplication() {
  const cvText = "A".repeat(120);
  return {
    id: "app-1",
    userId: "user-1",
    companyName: "Acme Corp",
    jobTitle: "Senior Engineer",
    industry: "SOFTWARE_ENGINEERING" as const,
    language: "EN" as const,
    jdText: "Looking for a TypeScript and PostgreSQL engineer with 5+ years experience.",
    scannedCvText: cvText,
    cvTextSnapshot: cvText,
    status: "SCANNED" as const,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    scanResult: {
      id: "scan-1",
      jobApplicationId: "app-1",
      matchScore: 85,
      jdKeywords: ["TypeScript", "PostgreSQL"],
      jobTitleAliases: ["Senior Engineer", "Kỹ sư Phần mềm"],
      keyCompetencies: ["TypeScript"],
      missingKeywords: ["PostgreSQL"],
      xyzSuggestions: [],
      summary: "Strong match",
      provider: "mock",
      generatedEmails: null,
      generatedCoverLetters: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z")
    }
  };
}

function createDeps(overrides: Partial<ScannerHandlerDeps> = {}): ScannerHandlerDeps {
  const scanService: ScanService = {
    createScan: vi.fn(async () => createMockApplication()),
    getScanDetail: vi.fn(async () => createMockApplication()),
    listApplications: vi.fn(async () => []),
    deleteApplication: vi.fn(async () => undefined),
    saveDraft: vi.fn(async () => createMockApplication()),
    rescanApplication: vi.fn(async () => createMockApplication()),
    generateEmail: vi.fn(async () => ({
      email: {
        recipientEmail: "hr@acme.dev",
        subject: "Application for Senior Engineer",
        body: "Dear Hiring Team,\n\nPlease find my resume.",
        generatedAt: "2026-01-01T00:00:00.000Z"
      },
      generatedEmails: {
        application: {
          recipientEmail: "hr@acme.dev",
          subject: "Application for Senior Engineer",
          body: "Dear Hiring Team,\n\nPlease find my resume.",
          generatedAt: "2026-01-01T00:00:00.000Z"
        }
      }
    })),
    generateCoverLetter: vi.fn(async () => ({
      coverLetter: {
        content: "Dear Acme Corp Hiring Team,\n\nI am excited to apply.\n\nSincerely,\nAlice",
        generatedAt: "2026-01-01T00:00:00.000Z"
      },
      generatedCoverLetters: {
        cover_letter_en: {
          content: "Dear Acme Corp Hiring Team,\n\nI am excited to apply.\n\nSincerely,\nAlice",
          generatedAt: "2026-01-01T00:00:00.000Z"
        }
      }
    })),
    saveEmailDraft: vi.fn(async (_userId, _id, input) => ({
      email: {
        ...(input.recipientEmail ? { recipientEmail: input.recipientEmail } : {}),
        subject: input.subject,
        body: input.body,
        generatedAt: "2026-01-01T00:00:00.000Z"
      },
      generatedEmails: {
        application_en: {
          subject: input.subject,
          body: input.body,
          generatedAt: "2026-01-01T00:00:00.000Z"
        }
      }
    })),
    saveCoverLetterDraft: vi.fn(async (_userId, _id, input) => ({
      coverLetter: {
        content: input.content,
        generatedAt: "2026-01-01T00:00:00.000Z"
      },
      generatedCoverLetters: {
        cover_letter_en: {
          content: input.content,
          generatedAt: "2026-01-01T00:00:00.000Z"
        }
      }
    }))
  };

  return {
    scanService,
    authenticate: async () => ({ userId: "user-1" }),
    ...overrides
  };
}

describe("requireUser", () => {
  it("returns userId for a valid access cookie", async () => {
    const token = await signAccessToken(
      { userId: "user-42", email: "a@b.com", name: "Alice" },
      TEST_SECRET
    );
    const req = new NextRequest("http://localhost/api/scans", {
      headers: { cookie: `${ACCESS_COOKIE_NAME}=${token}` }
    });

    await expect(requireUser(req, TEST_SECRET)).resolves.toEqual({ userId: "user-42" });
  });

  it("throws AuthRequiredError when cookie is missing", async () => {
    const req = new NextRequest("http://localhost/api/scans");
    await expect(requireUser(req, TEST_SECRET)).rejects.toMatchObject({
      statusCode: 401,
      code: "UNAUTHORIZED"
    });
  });
});

describe("scanner-handlers", () => {
  it("returns 401 with Cache-Control: no-store when unauthenticated", async () => {
    const deps = createDeps({
      authenticate: (req) => requireUser(req, TEST_SECRET)
    });
    const req = new NextRequest("http://localhost/api/scans/app-1");

    const res = await handleGetScan(req, "app-1", deps);
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    await expect(res.json()).resolves.toMatchObject({
      error: { code: "UNAUTHORIZED" }
    });
  });

  it("maps Prisma P2003 foreign key error to 401 on POST /api/scans", async () => {
    const deps = createDeps();
    vi.mocked(deps.scanService.createScan).mockRejectedValueOnce({ code: "P2003" });

    const req = new NextRequest("http://localhost/api/scans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        cvText: "A".repeat(120),
        jdText:
          "Looking for a senior TypeScript and PostgreSQL backend engineer with 5+ years of production system design experience."
      })
    });

    const res = await handleCreateScan(req, deps);
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("returns 201 for POST /api/scans with both JSON and multipart/form-data", async () => {
    const deps = createDeps({
      parseCv: vi.fn(async () => ({ text: "A".repeat(120), sourceType: "pdf" as const }))
    });

    const jsonReq = new NextRequest("http://localhost/api/scans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        cvText: "A".repeat(120),
        jdText:
          "Looking for a TypeScript and PostgreSQL engineer with 5+ years of experience building scalable distributed applications."
      })
    });
    const jsonRes = await handleCreateScan(jsonReq, deps);
    expect(jsonRes.status).toBe(201);
    expect(jsonRes.headers.get("Cache-Control")).toBe("no-store");

    const formData = new FormData();
    formData.append(
      "file",
      new File([new Uint8Array([1, 2, 3])], "resume.pdf", { type: "application/pdf" })
    );
    formData.append(
      "jdText",
      "Looking for a TypeScript and PostgreSQL engineer with 5+ years of experience building scalable distributed applications."
    );
    const multipartReq = new NextRequest("http://localhost/api/scans", {
      method: "POST",
      body: formData
    });
    const multipartRes = await handleCreateScan(multipartReq, deps);
    expect(multipartRes.status).toBe(201);
    expect(multipartRes.headers.get("Cache-Control")).toBe("no-store");
  });

  it("supports JD PDF upload with both CV PDF and pasted CV text, and validates missing/oversized JD", async () => {
    const parseCvMock = vi.fn(async (input) => {
      if ("buffer" in input) {
        return {
          text:
            input.fileName === "jd.pdf"
              ? "Job Description PDF content for Senior TypeScript Engineer with React, Next.js, Docker, and PostgreSQL production experience."
              : "Candidate CV PDF content with ReactJS, TypeScript, Node.js, and PostgreSQL enterprise frontend leadership experience.",
          sourceType: "pdf" as const
        };
      }
      return { text: input.rawText, sourceType: "text" as const };
    });
    const deps = createDeps({ parseCv: parseCvMock });

    // 1. CV PDF + JD PDF
    const dualPdfForm = new FormData();
    dualPdfForm.append(
      "file",
      new File([new Uint8Array([1, 2, 3])], "cv.pdf", { type: "application/pdf" })
    );
    dualPdfForm.append(
      "jdFile",
      new File([new Uint8Array([4, 5, 6])], "jd.pdf", { type: "application/pdf" })
    );
    const dualPdfRes = await handleCreateScan(
      new NextRequest("http://localhost/api/scans", { method: "POST", body: dualPdfForm }),
      deps
    );
    expect(dualPdfRes.status).toBe(201);
    expect(deps.scanService.createScan).toHaveBeenLastCalledWith(
      "user-1",
      expect.objectContaining({
        cvText: expect.stringContaining("Candidate CV PDF"),
        jdText: expect.stringContaining("Job Description PDF")
      })
    );

    // 2. Pasted CV Text + JD PDF
    const textPlusPdfForm = new FormData();
    textPlusPdfForm.append("cvText", "C".repeat(120));
    textPlusPdfForm.append(
      "jdFile",
      new File([new Uint8Array([4, 5, 6])], "jd.pdf", { type: "application/pdf" })
    );
    const textPlusPdfRes = await handleCreateScan(
      new NextRequest("http://localhost/api/scans", { method: "POST", body: textPlusPdfForm }),
      deps
    );
    expect(textPlusPdfRes.status).toBe(201);

    // 3. Missing both jdFile and jdText -> 400 VALIDATION_ERROR
    const missingJdForm = new FormData();
    missingJdForm.append(
      "file",
      new File([new Uint8Array([1, 2, 3])], "cv.pdf", { type: "application/pdf" })
    );
    const missingJdRes = await handleCreateScan(
      new NextRequest("http://localhost/api/scans", { method: "POST", body: missingJdForm }),
      deps
    );
    expect(missingJdRes.status).toBe(400);

    // 4. JD PDF extracted text exceeding JD_MAX_CHARS -> 400 VALIDATION_ERROR
    const oversizedDeps = createDeps({
      parseCv: vi.fn(async (input) => ({
        text: "buffer" in input && input.fileName === "huge-jd.pdf" ? "J".repeat(20_005) : "C".repeat(120),
        sourceType: "pdf" as const
      }))
    });
    const oversizedForm = new FormData();
    oversizedForm.append(
      "file",
      new File([new Uint8Array([1])], "cv.pdf", { type: "application/pdf" })
    );
    oversizedForm.append(
      "jdFile",
      new File([new Uint8Array([2])], "huge-jd.pdf", { type: "application/pdf" })
    );
    const oversizedRes = await handleCreateScan(
      new NextRequest("http://localhost/api/scans", { method: "POST", body: oversizedForm }),
      oversizedDeps
    );
    expect(oversizedRes.status).toBe(400);
  });

  it("maps CvParseError 413, 415, 422 and Content-Length 413 early guard on multipart POST /api/scans", async () => {
    const parseCvMock = vi.fn();
    const earlyReq = new NextRequest("http://localhost/api/scans", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=----test",
        "content-length": String(5 * 1024 * 1024 * 2 + 524_289)
      },
      body: "unused"
    });
    const earlyRes = await handleCreateScan(earlyReq, createDeps({ parseCv: parseCvMock }));
    expect(earlyRes.status).toBe(413);
    expect(parseCvMock).not.toHaveBeenCalled();

    for (const [status, code] of [
      [413, "FILE_TOO_LARGE"],
      [415, "UNSUPPORTED_FILE_TYPE"],
      [422, "CV_TEXT_TOO_SHORT"]
    ] as const) {
      const deps = createDeps({
        parseCv: vi.fn(async () => {
          throw new CvParseError(code, status, `Error ${code}`);
        })
      });
      const formData = new FormData();
      formData.append("file", new File([new Uint8Array([1])], "resume.pdf", { type: "application/pdf" }));
      formData.append(
        "jdText",
        "Looking for a senior TypeScript engineer with Postgres, Docker, and React architecture skills for enterprise products."
      );
      const req = new NextRequest("http://localhost/api/scans", {
        method: "POST",
        body: formData
      });
      const res = await handleCreateScan(req, deps);
      expect(res.status).toBe(status);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      await expect(res.json()).resolves.toMatchObject({ error: { code } });
    }
  });

  it("returns 400, 429, and 502 on POST /api/scans failures", async () => {
    const deps = createDeps();
    const badJsonRes = await handleCreateScan(
      new NextRequest("http://localhost/api/scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad-json"
      }),
      deps
    );
    expect(badJsonRes.status).toBe(400);

    const validBody = JSON.stringify({
      cvText: "A".repeat(120),
      jdText: "Looking for a TypeScript and PostgreSQL engineer with 5+ years of experience building scalable backend services."
    });

    vi.mocked(deps.scanService.createScan).mockRejectedValueOnce(
      new ScannerServiceError("Rate limit exceeded", 429, "RATE_LIMIT_EXCEEDED")
    );
    const rateRes = await handleCreateScan(
      new NextRequest("http://localhost/api/scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: validBody
      }),
      deps
    );
    expect(rateRes.status).toBe(429);

    vi.mocked(deps.scanService.createScan).mockRejectedValueOnce(new Error("Upstream Gemini timeout"));
    const aiErrRes = await handleCreateScan(
      new NextRequest("http://localhost/api/scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: validBody
      }),
      deps
    );
    expect(aiErrRes.status).toBe(502);
    await expect(aiErrRes.json()).resolves.toMatchObject({ error: { code: "AI_PROVIDER_ERROR" } });
  });

  it("handles PATCH /api/scans/[id] draft auto-save (200, 400, 404)", async () => {
    const deps = createDeps();
    const okRes = await handleUpdateScanDraft(
      new NextRequest("http://localhost/api/scans/app-1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cvText: "B".repeat(120) })
      }),
      "app-1",
      deps
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    expect(deps.scanService.saveDraft).toHaveBeenCalledWith("user-1", "app-1", {
      cvText: "B".repeat(120)
    });

    const badRes = await handleUpdateScanDraft(
      new NextRequest("http://localhost/api/scans/app-1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cvText: "short" })
      }),
      "app-1",
      deps
    );
    expect(badRes.status).toBe(400);

    vi.mocked(deps.scanService.saveDraft).mockRejectedValueOnce(
      new ScannerServiceError("Job application not found", 404, "APPLICATION_NOT_FOUND")
    );
    const missingRes = await handleUpdateScanDraft(
      new NextRequest("http://localhost/api/scans/missing", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cvText: "B".repeat(120) })
      }),
      "missing",
      deps
    );
    expect(missingRes.status).toBe(404);
  });

  it("handles GET, POST rescan, and DELETE /api/scans/[id]", async () => {
    const deps = createDeps();
    const getRes = await handleGetScan(new NextRequest("http://localhost/api/scans/app-1"), "app-1", deps);
    expect(getRes.status).toBe(200);

    const rescanRes = await handleRescan(
      new NextRequest("http://localhost/api/scans/app-1/rescan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cvText: "B".repeat(120) })
      }),
      "app-1",
      deps
    );
    expect(rescanRes.status).toBe(200);

    const delRes = await handleDeleteScan(
      new NextRequest("http://localhost/api/scans/app-1", { method: "DELETE" }),
      "app-1",
      deps
    );
    expect(delRes.status).toBe(204);
  });

  it("handles POST /api/scans/[id]/cover-letter validation, auth, and 404", async () => {
    const deps = createDeps();

    const okRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "VI" })
      }),
      "app-1",
      deps
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("no-store");
    expect(deps.scanService.generateCoverLetter).toHaveBeenCalledWith("user-1", "app-1", "VI");

    const invalidJsonRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{"
      }),
      "app-1",
      deps
    );
    expect(invalidJsonRes.status).toBe(400);

    const invalidLangRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "FR" })
      }),
      "app-1",
      deps
    );
    expect(invalidLangRes.status).toBe(400);

    const unauthDeps = createDeps({
      authenticate: async () => {
        throw new (await import("@/features/auth/server/require-user")).AuthRequiredError();
      }
    });
    const unauthRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "EN" })
      }),
      "app-1",
      unauthDeps
    );
    expect(unauthRes.status).toBe(401);

    vi.mocked(deps.scanService.generateCoverLetter).mockRejectedValueOnce(
      new ScannerServiceError("Job application not found", 404, "APPLICATION_NOT_FOUND")
    );
    const missingRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/missing/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "EN" })
      }),
      "missing",
      deps
    );
    expect(missingRes.status).toBe(404);

    const defaultLangRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
      }),
      "app-1",
      deps
    );
    expect(defaultLangRes.status).toBe(200);
    expect(deps.scanService.generateCoverLetter).toHaveBeenCalledWith("user-1", "app-1", undefined);

    vi.mocked(deps.scanService.generateCoverLetter).mockRejectedValueOnce(
      new ScannerServiceError("Rate limit exceeded", 429, "RATE_LIMIT_EXCEEDED")
    );
    const rateLimitRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "EN" })
      }),
      "app-1",
      deps
    );
    expect(rateLimitRes.status).toBe(429);

    vi.mocked(deps.scanService.generateCoverLetter).mockRejectedValueOnce(
      new Error("Upstream network error")
    );
    const providerErrRes = await handleGenerateCoverLetter(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "EN" })
      }),
      "app-1",
      deps
    );
    expect(providerErrRes.status).toBe(502);
  });

  it("handles PATCH /api/scans/[id]/email and /cover-letter draft auto-save", async () => {
    const deps = createDeps();

    const emailOk = await handleUpdateEmailDraft(
      new NextRequest("http://localhost/api/scans/app-1/email", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          language: "EN",
          subject: "Updated Subject",
          body: "Updated Body"
        })
      }),
      "app-1",
      deps
    );
    expect(emailOk.status).toBe(200);
    expect(emailOk.headers.get("Cache-Control")).toBe("no-store");
    expect(deps.scanService.saveEmailDraft).toHaveBeenCalledWith("user-1", "app-1", {
      language: "EN",
      recipientEmail: undefined,
      subject: "Updated Subject",
      body: "Updated Body"
    });

    const emailBad = await handleUpdateEmailDraft(
      new NextRequest("http://localhost/api/scans/app-1/email", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "EN", subject: "", body: "Body" })
      }),
      "app-1",
      deps
    );
    expect(emailBad.status).toBe(400);

    const clOk = await handleUpdateCoverLetterDraft(
      new NextRequest("http://localhost/api/scans/app-1/cover-letter", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "VI", content: "Updated Cover Letter" })
      }),
      "app-1",
      deps
    );
    expect(clOk.status).toBe(200);
    expect(deps.scanService.saveCoverLetterDraft).toHaveBeenCalledWith("user-1", "app-1", {
      language: "VI",
      content: "Updated Cover Letter"
    });

    vi.mocked(deps.scanService.saveCoverLetterDraft).mockRejectedValueOnce(
      new ScannerServiceError("Job application not found", 404, "APPLICATION_NOT_FOUND")
    );
    const clMissing = await handleUpdateCoverLetterDraft(
      new NextRequest("http://localhost/api/scans/missing/cover-letter", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ language: "EN", content: "Updated" })
      }),
      "missing",
      deps
    );
    expect(clMissing.status).toBe(404);
  });
});

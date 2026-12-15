import type { Request } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PayloadTooLargeException } from "@nestjs/common";
import { CV_MAX_FILE_BYTES } from "@career-os/shared";
import type { ScanService } from "./scan-service";
import { ScansController } from "./scans.controller";

const mockParseCvInput = vi.fn();

vi.mock("./cv-parser", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./cv-parser")>();
  return {
    ...actual,
    parseCvInput: (...args: Parameters<typeof actual.parseCvInput>) =>
      mockParseCvInput(...args),
  };
});

function createMockScanService(): ScanService {
  const sample = {
    id: "app_1",
    userId: "usr_1",
    companyName: "Acme",
    jobTitle: "Frontend Engineer",
    industry: "SOFTWARE_ENGINEERING" as const,
    language: "EN" as const,
    jdText: "J".repeat(120),
    scannedCvText: "C".repeat(120),
    cvTextSnapshot: "C".repeat(120),
    status: "SCANNED" as const,
    createdAt: new Date(),
    updatedAt: new Date(),
    scanResult: null,
  };

  return {
    listApplications: vi.fn().mockResolvedValue([]),
    createScan: vi.fn().mockResolvedValue(sample),
    getScanDetail: vi.fn().mockResolvedValue(sample),
    saveDraft: vi.fn().mockResolvedValue(sample),
    deleteApplication: vi.fn().mockResolvedValue(undefined),
    rescanApplication: vi.fn().mockResolvedValue(sample),
    generateEmail: vi.fn().mockResolvedValue({
      email: {
        subject: "Hi",
        body: "Body",
        generatedAt: new Date().toISOString(),
      },
      generatedEmails: {},
    }),
    saveEmailDraft: vi.fn().mockResolvedValue({
      email: {
        subject: "Hi",
        body: "Body",
        generatedAt: new Date().toISOString(),
      },
      generatedEmails: {},
    }),
    generateCoverLetter: vi.fn().mockResolvedValue({
      coverLetter: { content: "CL", generatedAt: new Date().toISOString() },
      generatedCoverLetters: {},
    }),
    saveCoverLetterDraft: vi.fn().mockResolvedValue({
      coverLetter: { content: "CL", generatedAt: new Date().toISOString() },
      generatedCoverLetters: {},
    }),
  };
}

describe("ScansController", () => {
  const user = {
    userId: "usr_1",
    email: "cuong@careeros.dev",
    name: "Cuong Pham",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockParseCvInput.mockImplementation(
      async (input: { rawText?: string }) => ({
        text:
          input.rawText ??
          "Senior Frontend Engineer experienced in React, TypeScript, Next.js, GraphQL, performance tuning, and distributed UI systems.",
        sourceType: input.rawText ? "text" : "pdf",
      }),
    );
  });

  it("lists applications for the authenticated user", async () => {
    const scanService = createMockScanService();
    const controller = new ScansController(scanService);

    const result = await controller.list(user);
    expect(result).toEqual({ applications: [] });
    expect(scanService.listApplications).toHaveBeenCalledWith("usr_1");
  });

  it("creates scan from JSON body and rejects invalid multipart without CV", async () => {
    const scanService = createMockScanService();
    const controller = new ScansController(scanService);

    const jsonReq = {
      headers: { "content-type": "application/json" },
      body: {
        cvText:
          "Senior Frontend Engineer experienced in React, TypeScript, Next.js, GraphQL, performance tuning, and automated testing across large platforms.",
        jdText:
          "Looking for a Senior Frontend Engineer experienced in React, TypeScript, Next.js, GraphQL, performance tuning, and distributed UI systems.",
        companyName: "Acme",
      },
    } as unknown as Request;

    const created = await controller.create(user, jsonReq);
    expect(created.application.id).toBe("app_1");
    expect(scanService.createScan).toHaveBeenCalledTimes(1);

    const emptyMultipartReq = {
      headers: { "content-type": "multipart/form-data; boundary=---abc" },
      body: {
        jdText:
          "Valid JD description text over one hundred characters long for automated contract test.",
      },
    } as unknown as Request;

    await expect(
      controller.create(user, emptyMultipartReq, {}),
    ).rejects.toThrow();
  });

  it("creates scan from multipart PDF CV (file) and PDF JD (jdFile), and rejects >10MB combined payload", async () => {
    const scanService = createMockScanService();
    const controller = new ScansController(scanService);

    const multipartReq = {
      headers: {
        "content-type": "multipart/form-data; boundary=---abc",
        "content-length": String(1024),
      },
      body: { companyName: "Viettel IDC", industry: "SOFTWARE_ENGINEERING" },
    } as unknown as Request;

    const files = {
      file: [
        {
          originalname: "cv.pdf",
          mimetype: "application/pdf",
          buffer: Buffer.from("%PDF-1.7 mock cv"),
        } as Express.Multer.File,
      ],
      jdFile: [
        {
          originalname: "jd.pdf",
          mimetype: "application/pdf",
          buffer: Buffer.from("%PDF-1.7 mock jd"),
        } as Express.Multer.File,
      ],
    };

    const out = await controller.create(user, multipartReq, files);
    expect(out.application.id).toBe("app_1");
    expect(mockParseCvInput).toHaveBeenCalledTimes(2);

    const oversizeReq = {
      headers: {
        "content-type": "multipart/form-data; boundary=---abc",
        "content-length": String(CV_MAX_FILE_BYTES * 2 + 600_000),
      },
      body: {},
    } as unknown as Request;

    await expect(
      controller.create(user, oversizeReq, {}),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it("handles detail, saveDraft, remove, email, and cover letter routes cleanly", async () => {
    const scanService = createMockScanService();
    const controller = new ScansController(scanService);

    const detail = await controller.detail(user, "app_1");
    expect(detail.application.id).toBe("app_1");

    const draft = await controller.saveDraft(user, "app_1", {
      cvText: "C".repeat(120),
    });
    expect(draft.application.id).toBe("app_1");

    await controller.remove(user, "app_1");
    expect(scanService.deleteApplication).toHaveBeenCalledWith(
      "usr_1",
      "app_1",
    );

    await controller.generateEmail(user, "app_1", { language: "VI" });
    expect(scanService.generateEmail).toHaveBeenCalledWith(
      "usr_1",
      "app_1",
      "VI",
    );

    await controller.saveEmailDraft(user, "app_1", {
      language: "EN",
      subject: "Subj",
      body: "Body",
    });
    expect(scanService.saveEmailDraft).toHaveBeenCalledWith("usr_1", "app_1", {
      language: "EN",
      recipientEmail: undefined,
      subject: "Subj",
      body: "Body",
    });

    await controller.generateCoverLetter(user, "app_1", { language: "EN" });
    expect(scanService.generateCoverLetter).toHaveBeenCalledWith(
      "usr_1",
      "app_1",
      "EN",
    );

    await controller.saveCoverLetterDraft(user, "app_1", {
      language: "VI",
      content: "Noi dung CL",
    });
    expect(scanService.saveCoverLetterDraft).toHaveBeenCalledWith(
      "usr_1",
      "app_1",
      {
        language: "VI",
        content: "Noi dung CL",
      },
    );
  });

  it("maps unexpected AI failure to 502 BadGatewayException and preserves P2025 for 404 filter mapping", async () => {
    const scanService = createMockScanService();
    vi.mocked(scanService.rescanApplication).mockRejectedValueOnce(
      new Error("Upstream crash"),
    );
    const controller = new ScansController(scanService);

    await expect(
      controller.rescan(user, "app_1", { cvText: "C".repeat(120) }),
    ).rejects.toMatchObject({ status: 502 });

    const p2025 = Object.assign(new Error("Record deleted"), { code: "P2025" });
    vi.mocked(scanService.rescanApplication).mockRejectedValueOnce(p2025);
    await expect(
      controller.rescan(user, "app_1", { cvText: "C".repeat(120) }),
    ).rejects.toMatchObject({ code: "P2025" });
  });
});

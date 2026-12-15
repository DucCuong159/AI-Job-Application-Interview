import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAIInteraction } from "@google/genai";
import { extractRecipientEmailFromJd, generateOutreachEmail } from "./email-generator";

function makeInteraction(payload: unknown): GoogleGenAIInteraction {
  return {
    id: "int_email_1",
    model: "gemini-3.5-flash-lite",
    outputs: [],
    steps: [
      {
        id: "step_1",
        type: "model_output",
        content: [{ type: "text", text: JSON.stringify(payload) }]
      }
    ],
    output_text: JSON.stringify(payload),
    status: "completed"
  } as unknown as GoogleGenAIInteraction;
}

describe("email-generator", () => {
  it("extracts HR/recruiter email from JD when present", () => {
    expect(
      extractRecipientEmailFromJd("Send your CV to talent@viettel.com.vn before Friday.")
    ).toBe("talent@viettel.com.vn");
    expect(extractRecipientEmailFromJd("No email address in this JD.")).toBeUndefined();
  });

  it("generates EN and VI application emails with phone, LinkedIn, and GitHub signature links from CV", async () => {
    const cvWithLinks = [
      "# Phạm Đức Cương",
      "[+84 898 233 259](tel:+84898233259) | [linkedin.com/in/duc-cuong](https://linkedin.com/in/duc-cuong) | [github.com/DucCuong159](https://github.com/DucCuong159)",
      "## SKILLS",
      "React.js, TypeScript, Next.js"
    ].join("\n");

    const enEmail = await generateOutreachEmail(
      {
        cvText: cvWithLinks,
        jdText: "Looking for Senior Frontend Engineer. Contact hr@acme.dev",
        companyName: "Acme Corp",
        jobTitle: "Senior Frontend Engineer",
        language: "EN"
      },
      { mode: "mock" }
    );

    expect(enEmail.recipientEmail).toBe("hr@acme.dev");
    expect(enEmail.subject).toContain("Application for Senior Frontend Engineer");
    expect(enEmail.body).toContain("Phone: +84 898 233 259");
    expect(enEmail.body).toContain("LinkedIn: https://linkedin.com/in/duc-cuong");
    expect(enEmail.body).toContain("GitHub: https://github.com/DucCuong159");

    const viEmail = await generateOutreachEmail(
      {
        cvText: cvWithLinks,
        jdText: "Tuyển Lập trình viên Frontend tại Viettel.",
        companyName: "Viettel AI",
        jobTitle: "Lập trình viên Frontend",
        language: "VI"
      },
      { mode: "mock" }
    );

    expect(viEmail.subject).toContain("Ứng tuyển vị trí Lập trình viên Frontend");
    expect(viEmail.body).toContain("Trân trọng,");
    expect(viEmail.body).toContain("Phone: +84 898 233 259");
    expect(viEmail.body).toContain("GitHub: https://github.com/DucCuong159");
  });

  it("calls gemini-3.5-flash-lite in gemini mode and appends missing CV contact links", async () => {
    const createInteractionFn = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("429 quota"), { statusCode: 429 }))
      .mockResolvedValueOnce(
        makeInteraction({
          recipientEmail: "jobs@acme.dev",
          subject: "Application for Frontend Engineer — Minh Tran",
          body: "Dear Hiring Team,\n\nI am excited to apply.\n\nBest regards,\nMinh Tran"
        })
      );

    const result = await generateOutreachEmail(
      {
        cvText: "# Minh Tran\n0901234567 | github.com/minhtran",
        jdText: "Hiring Frontend Engineer at Acme Corp. Email jobs@acme.dev",
        companyName: "Acme Corp",
        jobTitle: "Frontend Engineer",
        language: "EN"
      },
      {
        mode: "gemini",
        apiKey: "test-key",
        createInteractionFn
      }
    );

    expect(createInteractionFn).toHaveBeenCalledTimes(2);
    expect(result.recipientEmail).toBe("jobs@acme.dev");
    expect(result.body).toContain("Phone: 0901234567");
    expect(result.body).toContain("GitHub: https://github.com/minhtran");
  });
});

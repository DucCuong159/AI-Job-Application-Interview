import { describe, expect, it } from "vitest";
import { buildGmailComposeUrl } from "./gmail-compose";

describe("gmail-compose", () => {
  it("builds a valid Gmail compose URL with to, su, and body params", () => {
    const result = buildGmailComposeUrl({
      to: "hr@acme.dev",
      subject: "Application for Frontend Engineer",
      body: "Dear Hiring Team,\n\nPlease find my resume attached."
    });

    const parsed = new URL(result.url);
    expect(parsed.origin).toBe("https://mail.google.com");
    expect(parsed.pathname).toBe("/mail/");
    expect(parsed.searchParams.get("view")).toBe("cm");
    expect(parsed.searchParams.get("fs")).toBe("1");
    expect(parsed.searchParams.get("to")).toBe("hr@acme.dev");
    expect(parsed.searchParams.get("su")).toBe("Application for Frontend Engineer");
    expect(parsed.searchParams.get("body")).toContain("Dear Hiring Team");
    expect(result.isTruncated).toBe(false);
  });

  it("flags truncation when body exceeds safe URL length", () => {
    const result = buildGmailComposeUrl({
      to: "hr@acme.dev",
      subject: "Long email",
      body: "A".repeat(2500)
    });

    expect(result.isTruncated).toBe(true);
    expect(result.url.length).toBeLessThanOrEqual(2000);
  });
});

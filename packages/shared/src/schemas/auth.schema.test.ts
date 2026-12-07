import { describe, expect, it } from "vitest";
import { INDUSTRIES, loginSchema, registerSchema } from "../index";

describe("INDUSTRIES", () => {
  it("supports multi-industry domain-agnostic categories", () => {
    expect(INDUSTRIES.length).toBeGreaterThanOrEqual(7);
    expect(INDUSTRIES).toContain("MARKETING");
    expect(INDUSTRIES).toContain("SALES");
    expect(INDUSTRIES).toContain("FINANCE");
    expect(INDUSTRIES).toContain("PRODUCT");
    expect(INDUSTRIES).toContain("HR");
    expect(INDUSTRIES).toContain("OPERATIONS");
    expect(INDUSTRIES).toContain("SOFTWARE_ENGINEERING");
  });
});

describe("registerSchema", () => {
  it("normalizes email and trims name for valid payload", () => {
    const result = registerSchema.safeParse({
      name: "  Linh Nguyen  ",
      email: "  Linh.Nguyen@Example.COM ",
      password: "Password123"
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        name: "Linh Nguyen",
        email: "linh.nguyen@example.com",
        password: "Password123"
      });
    }
  });

  it("rejects short or overly long passwords (>72 bytes for bcrypt safety)", () => {
    const tooShort = registerSchema.safeParse({
      name: "Linh",
      email: "linh@example.com",
      password: "Pass1"
    });
    const tooLong = registerSchema.safeParse({
      name: "Linh",
      email: "linh@example.com",
      password: "A1" + "a".repeat(71)
    });

    expect(tooShort.success).toBe(false);
    expect(tooLong.success).toBe(false);
  });

  it("rejects password missing letters or digits, invalid email, and short name", () => {
    expect(
      registerSchema.safeParse({
        name: "A",
        email: "linh@example.com",
        password: "Password123"
      }).success
    ).toBe(false);

    expect(
      registerSchema.safeParse({
        name: "Linh",
        email: "not-an-email",
        password: "Password123"
      }).success
    ).toBe(false);

    expect(
      registerSchema.safeParse({
        name: "Linh",
        email: "linh@example.com",
        password: "onlyletters"
      }).success
    ).toBe(false);
  });
});

describe("loginSchema", () => {
  it("normalizes email and requires non-empty password", () => {
    const valid = loginSchema.safeParse({
      email: " User@Company.IO ",
      password: "secret"
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("user@company.io");
    }

    const emptyPass = loginSchema.safeParse({
      email: "user@company.io",
      password: ""
    });
    expect(emptyPass.success).toBe(false);

    const overlyLongPass = loginSchema.safeParse({
      email: "user@company.io",
      password: "a".repeat(73)
    });
    expect(overlyLongPass.success).toBe(false);
  });
});

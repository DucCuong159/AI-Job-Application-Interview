import { describe, expect, it } from "vitest";
import { APP_NAME, createHealthStatus, healthStatusSchema } from "./index";

describe("shared init foundation", () => {
  it("exposes a non-empty application name", () => {
    expect(APP_NAME).toBe("AI Career & Interview OS");
  });

  it("creates a valid health status payload for a service", () => {
    const payload = createHealthStatus("web");

    expect(payload.status).toBe("ok");
    expect(payload.service).toBe("web");
    expect(() => new Date(payload.timestamp).toISOString()).not.toThrow();
    expect(healthStatusSchema.parse(payload)).toEqual(payload);
  });

  it("rejects empty or whitespace-only service names", () => {
    expect(() => createHealthStatus("   ")).toThrow();
    expect(
      healthStatusSchema.safeParse({
        status: "ok",
        service: "",
        timestamp: new Date().toISOString()
      }).success
    ).toBe(false);
  });
});

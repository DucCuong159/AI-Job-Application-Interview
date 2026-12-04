import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn utility", () => {
  it("merges class names and ignores falsy values", () => {
    expect(cn("flex", false && "hidden", undefined, "items-center")).toBe("flex items-center");
  });

  it("resolves conflicting Tailwind utility classes by keeping the latest", () => {
    expect(cn("px-2 py-1 text-sm", "px-4 text-base")).toBe("py-1 px-4 text-base");
  });
});

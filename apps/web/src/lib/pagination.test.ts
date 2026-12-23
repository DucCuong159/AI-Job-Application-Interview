import { describe, expect, it } from "vitest";
import { clampPageNumber, getPaginationRange } from "./pagination";

describe("pagination helpers", () => {
  it("returns all pages when totalPages <= 7", () => {
    expect(getPaginationRange(1, 1)).toEqual([1]);
    expect(getPaginationRange(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(getPaginationRange(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("shows trailing ellipsis when current page is near the start", () => {
    expect(getPaginationRange(1, 20)).toEqual([1, 2, 3, 4, 5, "ellipsis", 20]);
    expect(getPaginationRange(3, 20)).toEqual([1, 2, 3, 4, 5, "ellipsis", 20]);
  });

  it("shows leading ellipsis when current page is near the end", () => {
    expect(getPaginationRange(20, 20)).toEqual([1, "ellipsis", 16, 17, 18, 19, 20]);
    expect(getPaginationRange(18, 20)).toEqual([1, "ellipsis", 16, 17, 18, 19, 20]);
  });

  it("shows both ellipses when current page is in the middle", () => {
    expect(getPaginationRange(10, 20)).toEqual([1, "ellipsis", 9, 10, 11, "ellipsis", 20]);
  });

  it("clamps invalid or out-of-range page numbers safely", () => {
    expect(clampPageNumber("abc", 10)).toBeNull();
    expect(clampPageNumber("", 10)).toBeNull();
    expect(clampPageNumber("0", 10)).toBe(1);
    expect(clampPageNumber("-5", 10)).toBe(1);
    expect(clampPageNumber("999", 10)).toBe(10);
    expect(clampPageNumber("5", 10)).toBe(5);
    expect(clampPageNumber("3.7", 10)).toBe(3);
  });
});

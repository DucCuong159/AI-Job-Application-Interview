export type PaginationToken = number | "ellipsis";

/**
 * Generates a compact sequence of 1-based page numbers with "ellipsis" markers.
 * Always includes the first and last page when totalPages > 1.
 */
export function getPaginationRange(
  currentPage: number,
  totalPages: number,
): PaginationToken[] {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeCurrent = Math.min(Math.max(1, Math.floor(currentPage)), safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, idx) => idx + 1);
  }

  if (safeCurrent <= 3) {
    return [1, 2, 3, 4, 5, "ellipsis", safeTotal];
  }

  if (safeCurrent >= safeTotal - 2) {
    return [
      1,
      "ellipsis",
      safeTotal - 4,
      safeTotal - 3,
      safeTotal - 2,
      safeTotal - 1,
      safeTotal,
    ];
  }

  return [1, "ellipsis", safeCurrent - 1, safeCurrent, safeCurrent + 1, "ellipsis", safeTotal];
}

/**
 * Parses a user-supplied page string and clamps it into [1, totalPages].
 * Returns null if the input is empty or non-numeric.
 */
export function clampPageNumber(raw: string, totalPages: number): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;

  const safeTotal = Math.max(1, Math.floor(totalPages));
  return Math.min(Math.max(1, Math.trunc(parsed)), safeTotal);
}

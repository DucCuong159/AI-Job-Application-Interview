import { normalizeForSearch, type ApplicationListItem } from "@career-os/shared";

export type ApplicationSortMode = "newest" | "score_desc" | "company_asc";

export interface ApplicationHistoryFilterOptions {
  query: string;
  sort: ApplicationSortMode;
}

export interface PaginatedApplicationsResult {
  items: ApplicationListItem[];
  page: number;
  totalPages: number;
  total: number;
}

function getTimestamp(value: string | Date): number {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function filterAndSortApplications(
  applications: readonly ApplicationListItem[],
  options: ApplicationHistoryFilterOptions,
): ApplicationListItem[] {
  const normalizedQuery = normalizeForSearch(options.query);

  const filtered = normalizedQuery
    ? applications.filter((app) => {
        if (normalizeForSearch(app.companyName).includes(normalizedQuery)) {
          return true;
        }
        if (normalizeForSearch(app.jobTitle).includes(normalizedQuery)) {
          return true;
        }
        if (
          app.scanResult?.jdKeywords.some((kw) =>
            normalizeForSearch(kw).includes(normalizedQuery),
          )
        ) {
          return true;
        }
        if (normalizeForSearch(app.jdPreview).includes(normalizedQuery)) {
          return true;
        }
        return false;
      })
    : [...applications];

  return filtered.sort((a, b) => {
    if (options.sort === "score_desc") {
      const scoreDiff = (b.scanResult?.matchScore ?? 0) - (a.scanResult?.matchScore ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      return getTimestamp(b.updatedAt) - getTimestamp(a.updatedAt);
    }

    if (options.sort === "company_asc") {
      const companyDiff = a.companyName.localeCompare(b.companyName, undefined, {
        sensitivity: "base",
      });
      if (companyDiff !== 0) return companyDiff;
      return getTimestamp(b.updatedAt) - getTimestamp(a.updatedAt);
    }

    return getTimestamp(b.updatedAt) - getTimestamp(a.updatedAt);
  });
}

export function paginateApplications(
  items: readonly ApplicationListItem[],
  requestedPage: number,
  pageSize: number = 10,
): PaginatedApplicationsResult {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const total = items.length;
  const totalPages = total === 0 ? 1 : Math.ceil(total / safeSize);
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  const start = (page - 1) * safeSize;

  return {
    items: items.slice(start, start + safeSize),
    page,
    totalPages,
    total,
  };
}

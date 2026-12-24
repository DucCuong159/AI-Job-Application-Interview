import type { ApplicationListItem } from "@career-os/shared";
import { describe, expect, it } from "vitest";
import {
  filterAndSortApplications,
  paginateApplications,
} from "./application-history-filters";

function makeApp(overrides: Partial<ApplicationListItem> = {}): ApplicationListItem {
  return {
    id: overrides.id ?? "app-1",
    companyName: overrides.companyName ?? "Viettel IDC",
    jobTitle: overrides.jobTitle ?? "Frontend Developer",
    industryGroup: overrides.industryGroup ?? "it",
    discipline: overrides.discipline ?? "software_engineering",
    role: overrides.role ?? "frontend_developer",
    language: overrides.language ?? "EN",
    jdPreview: overrides.jdPreview ?? "Build scalable cloud dashboards with React and TypeScript.",
    isEdited: overrides.isEdited ?? false,
    status: overrides.status ?? "SCANNED",
    createdAt: overrides.createdAt ?? "2026-12-01T00:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-10T00:00:00.000Z",
    scanResult: overrides.scanResult ?? {
      matchScore: 78,
      jdKeywords: ["React", "TypeScript", "Next.js"],
      missingKeywords: ["Docker"],
      provider: "mock",
    },
  };
}

describe("application-history-filters", () => {
  const apps = [
    makeApp({
      id: "a",
      companyName: "Công ty Phần mềm Alpha",
      jobTitle: "Frontend Engineer",
      jdPreview: "Work on design systems and accessibility.",
      updatedAt: "2026-12-05T00:00:00.000Z",
      scanResult: { matchScore: 72, jdKeywords: ["React", "Tailwind"], missingKeywords: [], provider: "mock" },
    }),
    makeApp({
      id: "b",
      companyName: "Beta Cloud",
      jobTitle: "Backend Developer",
      jdPreview: "Distributed microservices using Redis and BullMQ.",
      updatedAt: "2026-12-20T00:00:00.000Z",
      scanResult: { matchScore: 91, jdKeywords: ["Node.js", "PostgreSQL", "Redis"], missingKeywords: [], provider: "mock" },
    }),
    makeApp({
      id: "c",
      companyName: "Apex Growth",
      jobTitle: "Growth Marketing Manager",
      jdPreview: "Own paid acquisition and lifecycle funnels.",
      updatedAt: "2026-12-15T00:00:00.000Z",
      scanResult: { matchScore: 64, jdKeywords: ["GA4", "HubSpot"], missingKeywords: [], provider: "mock" },
    }),
  ];

  it("filters accent-insensitively by company, role, skill keyword, or JD preview", () => {
    expect(filterAndSortApplications(apps, { query: "phan mem", sort: "newest" }).map((a) => a.id)).toEqual(["a"]);
    expect(filterAndSortApplications(apps, { query: "postgresql", sort: "newest" }).map((a) => a.id)).toEqual(["b"]);
    expect(filterAndSortApplications(apps, { query: "accessibility", sort: "newest" }).map((a) => a.id)).toEqual(["a"]);
    expect(filterAndSortApplications(apps, { query: "marketing", sort: "newest" }).map((a) => a.id)).toEqual(["c"]);
  });

  it("sorts by newest, highest score, and company name A-Z", () => {
    expect(filterAndSortApplications(apps, { query: "", sort: "newest" }).map((a) => a.id)).toEqual(["b", "c", "a"]);
    expect(filterAndSortApplications(apps, { query: "", sort: "score_desc" }).map((a) => a.id)).toEqual(["b", "a", "c"]);
    expect(filterAndSortApplications(apps, { query: "", sort: "company_asc" }).map((a) => a.id)).toEqual(["c", "b", "a"]);
  });

  it("paginates items and clamps out-of-range page numbers", () => {
    const many = Array.from({ length: 23 }, (_, i) => makeApp({ id: `app-${i + 1}` }));
    const page1 = paginateApplications(many, 1, 10);
    expect(page1.items).toHaveLength(10);
    expect(page1.totalPages).toBe(3);
    expect(page1.page).toBe(1);

    const page99 = paginateApplications(many, 99, 10);
    expect(page99.page).toBe(3);
    expect(page99.items).toHaveLength(3);
  });
});

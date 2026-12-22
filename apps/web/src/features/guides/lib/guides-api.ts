import {
  GUIDE_SLUG_PATTERN,
  type GuideSlugEntryDto,
  type GuideTopicDetailDto,
  type GuideTopicSummaryDto,
} from "@career-os/shared";
import { getServerEnv } from "@/lib/env";

const GUIDE_REVALIDATE_SECONDS = 3600;
const GUIDE_FETCH_TIMEOUT_MS = 10_000;
const GUIDE_SLUGS_TIMEOUT_MS = 3_000;

function getGuidesApiBase(): string {
  return getServerEnv().API_INTERNAL_URL.replace(/\/+$/, "");
}

/**
 * Fetches all public interview guide summaries for ISR rendering.
 * Throws on non-OK HTTP responses so Next.js ISR preserves the last valid cached page.
 */
export async function fetchPublicGuides(): Promise<GuideTopicSummaryDto[]> {
  const response = await fetch(`${getGuidesApiBase()}/api/guides`, {
    method: "GET",
    next: { revalidate: GUIDE_REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(GUIDE_FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch public guides (HTTP ${response.status})`);
  }

  const body = (await response.json()) as { guides?: GuideTopicSummaryDto[] };
  return body.guides ?? [];
}

/**
 * Fetches guide slugs for `generateStaticParams` and `sitemap.ts`.
 * Falls back to `[]` with a 3s timeout so offline CI/Docker builds never fail.
 */
export async function fetchPublicGuideSlugs(): Promise<GuideSlugEntryDto[]> {
  try {
    const response = await fetch(`${getGuidesApiBase()}/api/guides/slugs`, {
      method: "GET",
      next: { revalidate: GUIDE_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(GUIDE_SLUGS_TIMEOUT_MS),
    });

    if (!response.ok) {
      return [];
    }

    const body = (await response.json()) as { slugs?: GuideSlugEntryDto[] };
    return body.slugs ?? [];
  } catch {
    return [];
  }
}

/**
 * Fetches a single public interview guide by slug.
 * Returns `null` on 404 (so the page can invoke `notFound()`), throws on other errors.
 */
export async function fetchPublicGuideBySlug(
  slug: string,
): Promise<GuideTopicDetailDto | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 160 || !GUIDE_SLUG_PATTERN.test(cleanSlug)) {
    return null;
  }

  const response = await fetch(
    `${getGuidesApiBase()}/api/guides/${encodeURIComponent(cleanSlug)}`,
    {
      method: "GET",
      next: { revalidate: GUIDE_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(GUIDE_FETCH_TIMEOUT_MS),
    },
  );

  if (response.status === 400 || response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch guide "${slug}" (HTTP ${response.status})`);
  }

  const body = (await response.json()) as { guide?: GuideTopicDetailDto };
  return body.guide ?? null;
}

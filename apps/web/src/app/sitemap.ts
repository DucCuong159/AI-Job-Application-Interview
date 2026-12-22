import type { MetadataRoute } from "next";
import { fetchPublicGuideSlugs } from "@/features/guides";
import { getServerEnv } from "@/lib/env";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  const slugs = await fetchPublicGuideSlugs();

  return [
    {
      url: `${baseUrl}/interview-guides`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...slugs.map((entry) => ({
      url: `${baseUrl}/interview-guides/${encodeURIComponent(entry.slug)}`,
      lastModified: new Date(entry.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}

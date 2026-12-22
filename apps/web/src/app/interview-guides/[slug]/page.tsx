import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  fetchPublicGuideBySlug,
  fetchPublicGuideSlugs,
  GuideDetailView,
} from "@/features/guides";
import { getServerEnv } from "@/lib/env";

export const revalidate = 3600;
export const dynamicParams = true;

interface GuideDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const slugs = await fetchPublicGuideSlugs();
  return slugs.map((entry) => ({ slug: entry.slug }));
}

export async function generateMetadata({
  params,
}: GuideDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const guide = await fetchPublicGuideBySlug(slug);

  if (!guide) {
    return {
      title: "Không tìm thấy cẩm nang | AI Career & Interview OS",
    };
  }

  const baseUrl = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  const canonicalUrl = `${baseUrl}/interview-guides/${encodeURIComponent(guide.slug)}`;

  return {
    title: guide.seoTitle,
    description: guide.seoDescription,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "article",
      title: guide.seoTitle,
      description: guide.seoDescription,
      url: canonicalUrl,
      locale: guide.language === "VI" ? "vi_VN" : "en_US",
      modifiedTime: guide.updatedAt,
    },
  };
}

export default async function GuideDetailPage({ params }: GuideDetailPageProps) {
  const { slug } = await params;
  const guide = await fetchPublicGuideBySlug(slug);

  if (!guide) {
    notFound();
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <GuideDetailView guide={guide} />
    </main>
  );
}

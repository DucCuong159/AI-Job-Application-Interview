import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import {
  GUIDE_SLUG_PATTERN,
  type GuideTopicDetailDto,
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { GuideDetailView } from "@/features/guides";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface GuideDetailPageProps {
  params: Promise<{ slug: string }>;
}

export const metadata: Metadata = {
  title: "Cẩm nang Phỏng vấn | AI Career & Interview OS",
  robots: { index: false, follow: false },
};

export default async function GuideDetailPage({ params }: GuideDetailPageProps) {
  const { slug } = await params;
  const cleanSlug = slug.trim();

  if (!cleanSlug || cleanSlug.length > 160 || !GUIDE_SLUG_PATTERN.test(cleanSlug)) {
    notFound();
  }

  const response = await serverApiFetch<{ guide: GuideTopicDetailDto }>(
    `/api/guides/${encodeURIComponent(cleanSlug)}`,
  );

  if (response.status === 401) {
    redirect(`/login?next=${encodeURIComponent(`/interview-guides/${cleanSlug}`)}`);
  }

  if (response.status === 400 || response.status === 404) {
    notFound();
  }

  if (!response.ok || !response.data?.guide) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <Alert variant="destructive">
          Không thể tải nội dung cẩm nang (HTTP {response.status}). Vui lòng thử lại sau.
        </Alert>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <GuideDetailView guide={response.data.guide} />
    </main>
  );
}

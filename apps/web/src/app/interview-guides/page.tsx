import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import type { GuideTopicSummaryDto } from "@career-os/shared";
import { ArrowLeft, BookOpen, Layers } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { GuideCatalog } from "@/features/guides";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cẩm nang Phỏng vấn Đa ngành | AI Career & Interview OS",
  robots: { index: false, follow: false },
};

export default async function InterviewGuidesPage() {
  const response = await serverApiFetch<{ guides: GuideTopicSummaryDto[] }>(
    "/api/guides",
  );

  if (response.status === 401) {
    redirect("/login?next=%2Finterview-guides");
  }

  if (!response.ok || !response.data?.guides) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <Alert variant="destructive">
          Không thể tải Cẩm nang Phỏng vấn (HTTP {response.status}). Vui lòng thử lại sau.
        </Alert>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Dashboard
          </Link>
          <Link
            href="/vault"
            className="inline-flex items-center gap-1 text-slate-500 transition-colors hover:text-slate-900"
          >
            <Layers className="h-3.5 w-3.5" />
            Interview Vault
          </Link>
        </div>

        <Badge variant="secondary" className="gap-1.5">
          <BookOpen className="h-3.5 w-3.5" />
          Knowledge Base · 7 Ngành Nghề
        </Badge>

        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Cẩm nang Phỏng vấn Thực chiến
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
          Tài liệu ôn tập dành riêng cho tài khoản đã đăng nhập: nắm chắc tiêu chí chấm điểm,
          câu hỏi mẫu, bẫy thường gặp và checklist trước giờ phỏng vấn theo từng ngành nghề.
        </p>
      </header>

      <GuideCatalog guides={response.data.guides} />
    </main>
  );
}

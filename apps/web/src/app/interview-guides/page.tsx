import Link from "next/link";
import type { Metadata } from "next";
import type { GuideTopicSummaryDto } from "@career-os/shared";
import { ArrowLeft, BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { fetchPublicGuides, GuideCatalog } from "@/features/guides";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Cẩm nang Phỏng vấn Đa ngành | AI Career & Interview OS",
  description:
    "Tổng hợp kiến thức cốt lõi, câu hỏi phỏng vấn mẫu, red flags và checklist chuẩn bị cho 7 ngành: Software Engineering, Marketing, Sales, Finance, Product, HR và Operations.",
};

export default async function InterviewGuidesPage() {
  let guides: GuideTopicSummaryDto[] = [];

  try {
    guides = await fetchPublicGuides();
  } catch {
    // shortcut: fallback to empty list during offline build; Stage 5 builds web after API healthcheck.
    guides = [];
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Trang chủ
          </Link>
          <Link
            href="/dashboard"
            className="text-slate-500 transition-colors hover:text-slate-900"
          >
            Dashboard
          </Link>
        </div>

        <Badge variant="secondary" className="gap-1.5">
          <BookOpen className="h-3.5 w-3.5" />
          Public Knowledge Base · 7 Ngành Nghề
        </Badge>

        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Cẩm nang Phỏng vấn Thực chiến
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
          Tài liệu mở không cần đăng nhập: nắm chắc tiêu chí chấm điểm, câu hỏi mẫu,
          bẫy thường gặp và checklist trước giờ phỏng vấn cho ngành nghề của bạn.
        </p>
      </header>

      <GuideCatalog guides={guides} />
    </main>
  );
}

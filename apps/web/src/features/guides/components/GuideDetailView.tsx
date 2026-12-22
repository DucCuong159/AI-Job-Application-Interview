import Link from "next/link";
import { INDUSTRY_LABELS, type GuideTopicDetailDto } from "@career-os/shared";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lightbulb,
  MessageSquareText,
  TriangleAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface GuideDetailViewProps {
  guide: GuideTopicDetailDto;
}

export function GuideDetailView({ guide }: GuideDetailViewProps) {
  return (
    <article className="space-y-8">
      <header className="space-y-4 border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link
            href="/interview-guides"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Tất cả cẩm nang
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{INDUSTRY_LABELS[guide.industry]}</Badge>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            {guide.readingTimeMin} phút đọc
          </span>
          <span className="text-xs text-slate-400">•</span>
          <span className="text-xs text-slate-500">
            Cập nhật {guide.updatedAt.slice(0, 10)}
          </span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          {guide.title}
        </h1>
        <p className="max-w-3xl text-base leading-relaxed text-slate-600">
          {guide.summary}
        </p>

        <nav
          aria-label="Mục lục nhanh"
          className="flex flex-wrap gap-2 pt-1 text-xs font-medium text-slate-600"
        >
          <a href="#key-concepts" className="rounded-md bg-slate-100 px-2.5 py-1 hover:bg-slate-200">
            1. Kiến thức cốt lõi
          </a>
          <a href="#common-questions" className="rounded-md bg-slate-100 px-2.5 py-1 hover:bg-slate-200">
            2. Câu hỏi mẫu
          </a>
          <a href="#red-flags" className="rounded-md bg-slate-100 px-2.5 py-1 hover:bg-slate-200">
            3. Red Flags
          </a>
          <a href="#checklist" className="rounded-md bg-slate-100 px-2.5 py-1 hover:bg-slate-200">
            4. Checklist trước buổi PV
          </a>
        </nav>
      </header>

      <section id="key-concepts" className="scroll-mt-6 space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Lightbulb className="h-5 w-5 text-amber-600" />
          Kiến thức cốt lõi
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {guide.keyConcepts.map((concept) => (
            <Card key={concept.title} className="border-slate-200 bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-slate-900">
                  {concept.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs leading-relaxed text-slate-600">
                {concept.explanation}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section id="common-questions" className="scroll-mt-6 space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <MessageSquareText className="h-5 w-5 text-slate-700" />
          Câu hỏi phỏng vấn mẫu
        </h2>
        <div className="space-y-4">
          {guide.commonQuestions.map((item, idx) => (
            <Card key={item.question} className="border-slate-200 bg-white">
              <CardHeader className="pb-3">
                <CardTitle className="text-base leading-snug text-slate-900">
                  {idx + 1}. {item.question}
                </CardTitle>
                <p className="text-xs text-slate-500">
                  <strong className="text-slate-700">Mục đích kiểm tra:</strong>{" "}
                  {item.whatInterviewerTests}
                </p>
              </CardHeader>
              <CardContent className="grid gap-3 text-xs md:grid-cols-2">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                  <p className="mb-1 font-semibold text-emerald-900">
                    Dàn ý trả lời mạnh
                  </p>
                  <p className="leading-relaxed text-slate-700">
                    {item.strongAnswerOutline}
                  </p>
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-3">
                  <p className="mb-1 font-semibold text-rose-900">
                    Bẫy thường gặp
                  </p>
                  <p className="leading-relaxed text-slate-700">
                    {item.commonPitfall}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section id="red-flags" className="scroll-mt-6 space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <TriangleAlert className="h-5 w-5 text-rose-600" />
            Red Flags cần tránh
          </h2>
          <Card className="border-rose-200 bg-rose-50/40">
            <CardContent className="pt-5">
              <ul className="space-y-2 text-xs leading-relaxed text-rose-950">
                {guide.redFlags.map((flag) => (
                  <li key={flag} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                    <span>{flag}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>

        <section id="checklist" className="scroll-mt-6 space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Checklist trước giờ phỏng vấn
          </h2>
          <Card className="border-emerald-200 bg-emerald-50/40">
            <CardContent className="pt-5">
              <ul className="space-y-2 text-xs leading-relaxed text-slate-800">
                {guide.checklist.map((entry) => (
                  <li key={entry} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{entry}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      </div>

      <section className="rounded-2xl bg-slate-900 px-6 py-8 text-white">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="text-lg font-bold">
              Luyện Mock Interview với AI theo chính CV &amp; JD của bạn
            </h2>
            <p className="text-xs text-slate-300">
              Chấm điểm từng câu, nhận câu trả lời mẫu cá nhân hóa và gom câu yếu vào Interview Prep Vault.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-white px-5 text-xs font-semibold text-slate-900 transition hover:bg-slate-100"
          >
            Bắt đầu luyện ngay
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>
    </article>
  );
}

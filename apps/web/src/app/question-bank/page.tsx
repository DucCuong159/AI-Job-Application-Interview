import type { Metadata } from "next";
import type { QuestionBankListResponseDto } from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { getSessionState } from "@/features/auth/server/auth-session";
import {
  parseQuestionBankSearchParams,
  QuestionBankWorkspace,
  toQuestionBankApiQueryString,
} from "@/features/question-bank";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ngân hàng câu hỏi | AI Career & Interview OS",
  description:
    "Tìm kiếm câu hỏi phỏng vấn theo ngành nghề, vị trí chuyên môn, cấp bậc kinh nghiệm và luyện tập trực tiếp cùng AI.",
};

interface QuestionBankPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function QuestionBankPage({
  searchParams,
}: QuestionBankPageProps) {
  const params = await searchParams;
  const filters = parseQuestionBankSearchParams(params);
  const apiQuery = toQuestionBankApiQueryString(filters);

  const [session, response] = await Promise.all([
    getSessionState(),
    serverApiFetch<QuestionBankListResponseDto>(`/api/questions?${apiQuery}`),
  ]);

  if (!response.ok || !response.data) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <Alert variant="destructive">
          Không thể tải Ngân hàng câu hỏi (HTTP {response.status}). Vui lòng tải lại trang.
        </Alert>
      </main>
    );
  }

  return (
    <QuestionBankWorkspace
      initialData={response.data}
      filters={filters}
      isAuthenticated={session.status === "authenticated"}
    />
  );
}

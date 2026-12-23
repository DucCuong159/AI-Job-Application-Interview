import { notFound, redirect } from "next/navigation";
import type {
  ApplicationListItem,
  InterviewLanguage,
  QuestionBankItemDto,
  QuestionPracticeAttemptDto,
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { getSessionState } from "@/features/auth/server/auth-session";
import { QuestionPracticeWorkspace } from "@/features/question-bank";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface PracticePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function QuestionPracticePage({
  params,
  searchParams,
}: PracticePageProps) {
  const [{ id }, resolvedSearch] = await Promise.all([params, searchParams]);
  const rawLang = Array.isArray(resolvedSearch.lang)
    ? resolvedSearch.lang[0]
    : resolvedSearch.lang;
  const initialLanguage: InterviewLanguage =
    rawLang?.trim().toUpperCase() === "EN" ? "EN" : "VI";
  const returnTo =
    initialLanguage === "EN"
      ? `/question-bank/${encodeURIComponent(id)}/practice?lang=EN`
      : `/question-bank/${encodeURIComponent(id)}/practice`;

  const session = await getSessionState();
  if (session.status !== "authenticated") {
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }

  const [questionRes, attemptsRes, scansRes] = await Promise.all([
    serverApiFetch<{ question: QuestionBankItemDto }>(
      `/api/questions/${encodeURIComponent(id)}`,
    ),
    serverApiFetch<{ attempts: QuestionPracticeAttemptDto[] }>(
      `/api/questions/${encodeURIComponent(id)}/attempts`,
    ),
    serverApiFetch<{ applications: ApplicationListItem[] }>("/api/scans"),
  ]);

  if (
    questionRes.status === 401 ||
    attemptsRes.status === 401 ||
    scansRes.status === 401
  ) {
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }

  if (questionRes.status === 404 || !questionRes.data?.question) {
    if (questionRes.status === 404) {
      notFound();
    }
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <Alert variant="destructive">
          Failed to load practice question (HTTP {questionRes.status}).
        </Alert>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <QuestionPracticeWorkspace
        question={questionRes.data.question}
        initialLanguage={initialLanguage}
        initialAttempts={attemptsRes.ok && attemptsRes.data ? attemptsRes.data.attempts : []}
        applications={scansRes.ok && scansRes.data ? scansRes.data.applications : []}
      />
    </main>
  );
}

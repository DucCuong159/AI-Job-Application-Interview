import { notFound, redirect } from "next/navigation";
import type { InterviewSessionDetailDto } from "@career-os/shared";
import { getSessionState } from "@/features/auth/server/auth-session";
import { InterviewRoomWorkspace } from "@/features/interview";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface InterviewSessionPageProps {
  params: Promise<{ sessionId: string }>;
}

export default async function InterviewSessionPage({
  params
}: InterviewSessionPageProps) {
  const sessionState = await getSessionState();
  if (sessionState.status !== "authenticated") {
    redirect("/login");
  }

  const { sessionId } = await params;
  const response = await serverApiFetch<{ session: InterviewSessionDetailDto }>(
    `/api/interviews/${encodeURIComponent(sessionId)}`
  );

  if (response.status === 401) {
    redirect("/login");
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok || !response.data?.session) {
    throw new Error(`Failed to load interview session (${response.status})`);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1680px] flex-col px-4 py-4 sm:px-6 lg:h-dvh lg:overflow-hidden lg:px-8">
      <InterviewRoomWorkspace
        key={response.data.session.id}
        initialSession={response.data.session}
      />
    </main>
  );
}

import { notFound, redirect } from "next/navigation";
import type { DebriefDetailDto } from "@career-os/shared";
import { getSessionState } from "@/features/auth/server/auth-session";
import { DebriefReportView } from "@/features/debrief";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface DebriefDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function DebriefDetailPage({
  params,
}: DebriefDetailPageProps) {
  const session = await getSessionState();
  if (session.status !== "authenticated") {
    redirect("/login");
  }

  const { id } = await params;
  const response = await serverApiFetch<{ debrief: DebriefDetailDto }>(
    `/api/debriefs/${encodeURIComponent(id)}`,
  );

  if (response.status === 401) {
    redirect("/login");
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok || !response.data?.debrief) {
    throw new Error(`Failed to load debrief report (${response.status})`);
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <DebriefReportView
        key={response.data.debrief.id}
        initialDebrief={response.data.debrief}
      />
    </main>
  );
}

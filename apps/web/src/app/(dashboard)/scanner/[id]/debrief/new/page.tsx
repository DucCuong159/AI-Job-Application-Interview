import { notFound, redirect } from "next/navigation";
import type { InterviewLanguage, JobApplicationWithScan } from "@career-os/shared";
import { getSessionState } from "@/features/auth/server/auth-session";
import { DebriefForm } from "@/features/debrief";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface NewDebriefPageProps {
  params: Promise<{ id: string }>;
}

export default async function NewDebriefPage({ params }: NewDebriefPageProps) {
  const session = await getSessionState();
  if (session.status !== "authenticated") {
    redirect("/login");
  }

  const { id } = await params;
  const response = await serverApiFetch<{ application: JobApplicationWithScan }>(
    `/api/scans/${encodeURIComponent(id)}`,
  );

  if (response.status === 401) {
    redirect("/login");
  }
  if (response.status === 404) {
    notFound();
  }
  if (!response.ok || !response.data?.application) {
    throw new Error(`Failed to load application for debrief (${response.status})`);
  }

  const application = response.data.application;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <DebriefForm
        jobApplicationId={application.id}
        companyName={application.companyName}
        jobTitle={application.jobTitle}
        defaultLanguage={(application.language as InterviewLanguage) || "EN"}
      />
    </main>
  );
}

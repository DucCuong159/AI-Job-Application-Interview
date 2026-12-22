import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type {
  DebriefSummaryDto,
  InterviewLanguage,
  InterviewSessionSummaryDto,
  JobApplicationWithScan,
} from "@career-os/shared";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSessionState } from "@/features/auth/server/auth-session";
import { PowerEditWorkspace } from "@/features/scanner";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface ScannerDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ScannerDetailPage({
  params,
}: ScannerDetailPageProps) {
  const session = await getSessionState();

  if (session.status !== "authenticated") {
    redirect("/login");
  }

  const { id } = await params;
  const [scanResponse, interviewsResponse, debriefsResponse] = await Promise.all([
    serverApiFetch<{ application: JobApplicationWithScan }>(
      `/api/scans/${encodeURIComponent(id)}`
    ),
    serverApiFetch<{ sessions: InterviewSessionSummaryDto[] }>(
      `/api/interviews?jobApplicationId=${encodeURIComponent(id)}`
    ),
    serverApiFetch<{ debriefs: DebriefSummaryDto[] }>(
      `/api/debriefs?jobApplicationId=${encodeURIComponent(id)}`
    ),
  ]);

  if (
    scanResponse.status === 401 ||
    interviewsResponse.status === 401 ||
    debriefsResponse.status === 401
  ) {
    redirect("/login");
  }
  if (scanResponse.status === 404) {
    notFound();
  }
  if (!scanResponse.ok || !scanResponse.data?.application?.scanResult) {
    if (scanResponse.ok && !scanResponse.data?.application?.scanResult) {
      notFound();
    }
    throw new Error(`Failed to load scan detail (${scanResponse.status})`);
  }
  const application = scanResponse.data.application;
  const scanResult = application.scanResult!;
  const interviewSessions =
    interviewsResponse.ok && interviewsResponse.data?.sessions
      ? interviewsResponse.data.sessions
      : [];
  const debriefs =
    debriefsResponse.ok && debriefsResponse.data?.debriefs
      ? debriefsResponse.data.debriefs
      : [];

  return (
    <main className="mx-auto w-full max-w-[1680px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link href="/dashboard">
          <Button type="button" variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Button>
        </Link>
      </div>

      <PowerEditWorkspace
        applicationId={application.id}
        userName={session.user.name}
        companyName={application.companyName}
        jobTitle={application.jobTitle}
        jdText={application.jdText}
        scannedCvText={application.scannedCvText}
        initialCvText={application.cvTextSnapshot}
        aiScore={scanResult.matchScore}
        provider={scanResult.provider}
        jdKeywords={scanResult.jdKeywords}
        jobTitleAliases={scanResult.jobTitleAliases}
        summary={scanResult.summary}
        xyzSuggestions={scanResult.xyzSuggestions}
        generatedEmails={scanResult.generatedEmails}
        generatedCoverLetters={scanResult.generatedCoverLetters}
        language={application.language as InterviewLanguage}
        interviewSessions={interviewSessions}
        debriefs={debriefs}
      />
    </main>
  );
}

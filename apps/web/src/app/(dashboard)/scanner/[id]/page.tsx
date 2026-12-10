import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSessionState } from "@/features/auth/server/auth-session";
import { PowerEditWorkspace } from "@/features/scanner";
import { prismaScannerDb } from "@/features/scanner/server/prisma-scanner-db";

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
  const application = await prismaScannerDb.findApplicationByIdForUser(
    id,
    session.user.id,
  );

  if (!application || !application.scanResult) {
    notFound();
  }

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
        aiScore={application.scanResult.matchScore}
        provider={application.scanResult.provider}
        jdKeywords={application.scanResult.jdKeywords}
        jobTitleAliases={application.scanResult.jobTitleAliases}
        summary={application.scanResult.summary}
        xyzSuggestions={application.scanResult.xyzSuggestions}
        generatedEmails={application.scanResult.generatedEmails}
        generatedCoverLetters={application.scanResult.generatedCoverLetters}
      />
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import type {
  ApplicationListItem,
  InterviewSessionSummaryDto,
} from "@career-os/shared";
import { BookOpen, Layers, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LogoutButton } from "@/features/auth";
import { getSessionState } from "@/features/auth/server/auth-session";
import { ApplicationList, NewScanModal } from "@/features/scanner";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSessionState();

  if (session.status === "unauthenticated") {
    redirect("/login");
  }

  if (session.status === "missing_user") {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-10">
        <Card>
          <CardHeader>
            <CardTitle>Session No Longer Active</CardTitle>
            <CardDescription>
              Your authentication token is valid, but the associated account
              record could not be found.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="destructive">
              Sign out to clear your session cookies and log in again.
            </Alert>
            <LogoutButton />
          </CardContent>
        </Card>
      </main>
    );
  }

  const { user } = session;
  const scansResponse = await serverApiFetch<{
    applications: ApplicationListItem[];
  }>("/api/scans");
  if (scansResponse.status === 401) {
    redirect("/login");
  }
  if (!scansResponse.ok || !scansResponse.data) {
    throw new Error(`Failed to load dashboard applications (${scansResponse.status})`);
  }
  const applications = scansResponse.data.applications;
  const sessionsByApp: Record<string, InterviewSessionSummaryDto[]> = {};
  if (applications.length > 0) {
    const appIdsParam = encodeURIComponent(
      applications.map((item) => item.id).join(",")
    );
    const interviewsResponse = await serverApiFetch<{
      sessions: InterviewSessionSummaryDto[];
    }>(`/api/interviews?jobApplicationIds=${appIdsParam}`);
    if (interviewsResponse.status === 401) {
      redirect("/login");
    }
    if (interviewsResponse.ok && interviewsResponse.data?.sessions) {
      for (const item of interviewsResponse.data.sessions) {
        const bucket = sessionsByApp[item.jobApplicationId] ?? [];
        bucket.push(item);
        sessionsByApp[item.jobApplicationId] = bucket;
      }
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div>
          <Badge variant="secondary" className="mb-2 gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Authenticated Session Active
          </Badge>
          <h1 className="text-2xl font-bold text-slate-900">
            Welcome, {user.name}
          </h1>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/question-bank"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Question Bank
          </Link>
          <Link
            href="/vault"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <Layers className="h-3.5 w-3.5" />
            Interview Vault
          </Link>
          <NewScanModal />
          <LogoutButton />
        </div>
      </header>

      <section>
        <ApplicationList
          applications={applications}
          interviewSessionsByApp={sessionsByApp}
        />
      </section>
    </main>
  );
}

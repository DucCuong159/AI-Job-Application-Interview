import Link from "next/link";
import { BookOpen, FileText, Mic } from "lucide-react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getSessionState } from "@/features/auth/server/auth-session";

export default async function HomePage() {
  let isAuthenticated = false;
  try {
    const session = await getSessionState();
    isAuthenticated = session.status === "authenticated";
  } catch {
    isAuthenticated = false;
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="mb-10 space-y-5">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          AI Career &amp; Interview OS
        </h1>
        <div className="flex flex-wrap gap-3">
          <Link
            href={isAuthenticated ? "/dashboard" : "/login"}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            {isAuthenticated ? "Go to Dashboard" : "Sign In"}
          </Link>
          <Link
            href="/question-bank"
            className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-900 transition hover:bg-slate-100"
          >
            Question Bank
          </Link>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <FileText className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">CV–JD ATS Studio</CardTitle>
            <CardDescription>
              Match your CV against any JD, optimize bullets live, and export
              A4 PDF.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <Mic className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">
              AI Mock Interview (4 Rounds)
            </CardTitle>
            <CardDescription>
              Practice HR, Specialist, Executive, and Offer Negotiation rounds
              with voice and AI scoring.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <BookOpen className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">
              Debrief, Vault &amp; Question Bank
            </CardTitle>
            <CardDescription>
              Review real interviews, compile weak spots into a prep vault, and
              drill 1,200+ bilingual questions.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </main>
  );
}

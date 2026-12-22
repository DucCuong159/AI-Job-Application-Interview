import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="mb-10 space-y-4">
        <Badge variant="secondary" className="gap-1.5">
          <Sparkles className="h-3.5 w-3.5" />
          AI Career &amp; Interview OS · Module 1
        </Badge>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Multi-Industry CV Vault &amp; Real-Time ATS Matcher
        </h1>
        <p className="max-w-2xl text-lg text-slate-600">
          Benchmark your CV against any Job Description across Marketing, Sales,
          Finance, Product, HR, Operations, and Engineering — then refine
          bullets in real time with zero latency.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/login"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            Sign in to Workspace
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/register"
            className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-900 transition hover:bg-slate-100"
          >
            Create Account
          </Link>
          <Link
            href="/interview-guides"
            className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
          >
            Interview Guides
          </Link>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <ShieldCheck className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">Rotation-Hardened Auth</CardTitle>
            <CardDescription>
              15m Access JWT + 7d Refresh token rotation stored in HttpOnly
              cookies with reuse detection.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Protected at the Next.js 16 boundary via proxy.ts and jose.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <FileSearch className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">
              CV Vault &amp; AI Gap Analysis
            </CardTitle>
            <CardDescription>
              Parse PDF or raw CV text, match JD competencies, and generate
              Google XYZ rewrites.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Supports English and Vietnamese JDs across every domain.
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CheckCircle2 className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">
              0ms Power Edit Split-Screen
            </CardTitle>
            <CardDescription>
              Live deterministic ATS scoring powered by useDeferredValue for
              instant responsiveness.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Save improved drafts as immutable new CV versions.
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

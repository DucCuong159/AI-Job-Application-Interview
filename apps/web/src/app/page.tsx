import { Boxes, Database, Layers } from "lucide-react";
import { APP_NAME } from "@career-os/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="mb-10 space-y-4">
        <Badge variant="secondary" className="gap-1.5">
          <Layers className="h-3.5 w-3.5" />
          {APP_NAME}
        </Badge>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Monorepo Workspace Ready
        </h1>
        <p className="max-w-2xl text-lg text-slate-600">
          Clean pnpm workspace foundation with Next.js 16 App Router, TypeScript Strict Mode,
          Tailwind CSS v4, shared Zod contracts, and local PostgreSQL 16 Docker setup.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <Layers className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">Next.js 16 Web App</CardTitle>
            <CardDescription>
              App Router workspace configured with Tailwind CSS v4 and strict ESLint rules.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Located in apps/web (@career-os/web).
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Boxes className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">Shared Workspace Package</CardTitle>
            <CardDescription>
              Centralized TypeScript contracts and Zod validation utilities shared across apps.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Located in packages/shared (@career-os/shared).
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Database className="mb-2 h-5 w-5 text-slate-700" />
            <CardTitle className="text-base">PostgreSQL 16 Infrastructure</CardTitle>
            <CardDescription>
              Containerized PostgreSQL 16 service ready for schema migrations and feature modules.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Defined in docker-compose.yml.
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LogoutButton } from "@/features/auth";
import { getSessionState } from "@/features/auth/server/auth-session";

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
              Your authentication token is valid, but the associated account record could not be
              found.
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

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <Badge variant="secondary" className="mb-2 gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Authenticated Session Active
          </Badge>
          <h1 className="text-2xl font-bold text-slate-900">Welcome, {user.name}</h1>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>
        <LogoutButton />
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Stage 1 Foundation Verified</CardTitle>
          <CardDescription>
            PostgreSQL 16 + Prisma 6 + Next.js 16 proxy.ts (jose) + Refresh Token rotation active.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          Your protected SSR route and HttpOnly cookie session are working. Stage 2 will attach
          the CV Vault, synchronous CV-JD AI Scanner, and Power Edit Split-Screen here.
        </CardContent>
      </Card>
    </main>
  );
}

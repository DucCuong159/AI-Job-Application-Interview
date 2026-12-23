import { redirect } from "next/navigation";
import type { InterviewVaultDto } from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { VaultWorkspace } from "@/features/vault";
import { serverApiFetch } from "@/lib/server-api";

export const dynamic = "force-dynamic";

interface VaultPageProps {
  searchParams: Promise<{
    applicationIds?: string | string[];
    scope?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function VaultPage({ searchParams }: VaultPageProps) {
  const params = await searchParams;
  const rawAppIds = firstParam(params.applicationIds)?.trim();
  const rawScope = firstParam(params.scope)?.trim();

  const apiParams = new URLSearchParams();
  if (rawAppIds) {
    apiParams.set("applicationIds", rawAppIds);
  }
  if (rawScope === "weak" || rawScope === "all") {
    apiParams.set("scope", rawScope);
  }

  const queryString = apiParams.toString();
  const path = queryString ? `/api/debriefs/vault?${queryString}` : "/api/debriefs/vault";

  const response = await serverApiFetch<{ vault: InterviewVaultDto }>(path);
  if (response.status === 401) {
    const returnTo = queryString ? `/vault?${queryString}` : "/vault";
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }

  if (!response.ok || !response.data?.vault) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <Alert variant="destructive">
          Failed to load your Interview Prep Vault (HTTP {response.status}). Please refresh and try again.
        </Alert>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <VaultWorkspace vault={response.data.vault} />
    </main>
  );
}

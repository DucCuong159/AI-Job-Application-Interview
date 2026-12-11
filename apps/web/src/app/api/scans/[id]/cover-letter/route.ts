import type { NextRequest } from "next/server";
import { getScannerHandlerDeps } from "@/features/scanner/server/scanner-deps";
import { handleGenerateCoverLetter } from "@/features/scanner/server/scanner-handlers";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleGenerateCoverLetter(request, id, getScannerHandlerDeps());
}

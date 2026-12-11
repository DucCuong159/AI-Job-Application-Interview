import type { NextRequest } from "next/server";
import { getScannerHandlerDeps } from "@/features/scanner/server/scanner-deps";
import { handleRescan } from "@/features/scanner/server/scanner-handlers";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleRescan(request, id, getScannerHandlerDeps());
}

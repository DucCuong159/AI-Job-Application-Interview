import type { NextRequest } from "next/server";
import { getScannerHandlerDeps } from "@/features/scanner/server/scanner-deps";
import {
  handleGenerateEmail,
  handleUpdateEmailDraft
} from "@/features/scanner/server/scanner-handlers";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleGenerateEmail(request, id, getScannerHandlerDeps());
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleUpdateEmailDraft(request, id, getScannerHandlerDeps());
}

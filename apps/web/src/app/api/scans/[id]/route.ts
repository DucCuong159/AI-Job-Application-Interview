import type { NextRequest } from "next/server";
import { getScannerHandlerDeps } from "@/features/scanner/server/scanner-deps";
import {
  handleDeleteScan,
  handleGetScan,
  handleUpdateScanDraft
} from "@/features/scanner/server/scanner-handlers";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleGetScan(request, id, getScannerHandlerDeps());
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleUpdateScanDraft(request, id, getScannerHandlerDeps());
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return handleDeleteScan(request, id, getScannerHandlerDeps());
}

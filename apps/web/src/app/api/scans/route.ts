import type { NextRequest } from "next/server";
import { getScannerHandlerDeps } from "@/features/scanner/server/scanner-deps";
import { handleCreateScan } from "@/features/scanner/server/scanner-handlers";

export async function POST(request: NextRequest) {
  return handleCreateScan(request, getScannerHandlerDeps());
}

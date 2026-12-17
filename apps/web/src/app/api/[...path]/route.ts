import type { NextRequest } from "next/server";
import { forwardToApi } from "@/lib/api-proxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return forwardToApi(request);
}

export async function POST(request: NextRequest) {
  return forwardToApi(request);
}

export async function PATCH(request: NextRequest) {
  return forwardToApi(request);
}

export async function PUT(request: NextRequest) {
  return forwardToApi(request);
}

export async function DELETE(request: NextRequest) {
  return forwardToApi(request);
}

export async function HEAD(request: NextRequest) {
  return forwardToApi(request);
}

export async function OPTIONS(request: NextRequest) {
  return forwardToApi(request);
}

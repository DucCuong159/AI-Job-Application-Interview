import type { NextRequest } from "next/server";
import { handleLogout } from "@/features/auth/server/auth-handlers";
import { prisma } from "@/lib/prisma";
import { createPrismaAuthDb } from "@/features/auth/server/prisma-auth-db";

export async function POST(request: NextRequest) {
  return handleLogout(request, { db: createPrismaAuthDb(prisma) });
}

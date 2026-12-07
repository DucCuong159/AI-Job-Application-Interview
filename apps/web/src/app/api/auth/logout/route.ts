import type { NextRequest } from "next/server";
import { handleLogout } from "@/lib/auth-handlers";
import { prisma } from "@/lib/prisma";
import { createPrismaAuthDb } from "@/lib/prisma-auth-db";

export async function POST(request: NextRequest) {
  return handleLogout(request, { db: createPrismaAuthDb(prisma) });
}

import type { NextRequest } from "next/server";
import { handleLogin } from "@/features/auth/server/auth-handlers";
import { getServerEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { createPrismaAuthDb } from "@/features/auth/server/prisma-auth-db";

export async function POST(request: NextRequest) {
  const env = getServerEnv();
  return handleLogin(request, {
    db: createPrismaAuthDb(prisma),
    secrets: {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET
    }
  });
}

import type { NextRequest } from "next/server";
import { handleRefreshGet, handleRefreshPost } from "@/features/auth/server/auth-handlers";
import { getServerEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { createPrismaAuthDb } from "@/features/auth/server/prisma-auth-db";

function getDeps() {
  const env = getServerEnv();
  return {
    db: createPrismaAuthDb(prisma),
    secrets: {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET
    }
  };
}

export async function GET(request: NextRequest) {
  return handleRefreshGet(request, getDeps());
}

export async function POST(request: NextRequest) {
  return handleRefreshPost(request, getDeps());
}

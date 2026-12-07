import type { NextRequest } from "next/server";
import { handleMe } from "@/lib/auth-handlers";
import { getServerEnv } from "@/lib/env";

export async function GET(request: NextRequest) {
  const env = getServerEnv();
  return handleMe(request, {
    secrets: {
      accessSecret: env.JWT_ACCESS_SECRET
    }
  });
}

import { cookies } from "next/headers";
import type { AuthUserSummary } from "./auth-service";
import { ACCESS_COOKIE_NAME } from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { verifyAccessToken } from "@/lib/jwt";
import { prisma } from "@/lib/prisma";

export type SessionState =
  | { status: "unauthenticated" }
  | { status: "missing_user" }
  | { status: "authenticated"; user: AuthUserSummary };

export async function resolveSessionState(input: {
  accessToken: string | undefined;
  accessSecret: string;
  findUserById: (id: string) => Promise<AuthUserSummary | null>;
}): Promise<SessionState> {
  if (!input.accessToken) {
    return { status: "unauthenticated" };
  }

  let userId: string;
  try {
    const payload = await verifyAccessToken(input.accessToken, input.accessSecret);
    userId = payload.sub;
  } catch {
    return { status: "unauthenticated" };
  }

  const user = await input.findUserById(userId);
  if (!user) {
    return { status: "missing_user" };
  }

  return { status: "authenticated", user };
}

export async function getSessionState(): Promise<SessionState> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value;
  if (!accessToken) {
    return { status: "unauthenticated" };
  }

  const env = getServerEnv();
  return resolveSessionState({
    accessToken,
    accessSecret: env.JWT_ACCESS_SECRET,
    findUserById: (id) =>
      prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          name: true
        }
      })
  });
}

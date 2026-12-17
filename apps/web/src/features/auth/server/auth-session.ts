import { cookies } from "next/headers";
import type { AuthUserSummary } from "@career-os/shared";
import { ACCESS_COOKIE_NAME } from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { verifyAccessToken } from "@/lib/jwt";
import { serverApiFetch } from "@/lib/server-api";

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
    findUserById: async () => {
      const response = await serverApiFetch<{ user: AuthUserSummary }>("/api/auth/me");
      if (response.status === 404 || response.status === 401) {
        return null;
      }
      if (!response.ok || !response.data) {
        throw new Error(`Failed to verify session with backend API (${response.status})`);
      }
      return response.data.user;
    }
  });
}

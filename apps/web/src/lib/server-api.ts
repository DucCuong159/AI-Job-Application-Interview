import { cookies } from "next/headers";
import { getServerEnv } from "./env";

export interface ServerApiResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
}

export async function serverApiFetch<T>(path: string): Promise<ServerApiResponse<T>> {
  const env = getServerEnv();
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((entry) => `${entry.name}=${entry.value}`)
    .join("; ");

  const cleanBase = env.API_INTERNAL_URL.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;

  try {
    const response = await fetch(`${cleanBase}${cleanPath}`, {
      method: "GET",
      headers: cookieHeader ? { cookie: cookieHeader } : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: null
      };
    }

    const data = (await response.json()) as T;
    return {
      ok: true,
      status: response.status,
      data
    };
  } catch {
    return {
      ok: false,
      status: 503,
      data: null
    };
  }
}

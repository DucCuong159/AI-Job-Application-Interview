"use client";

const NON_REFRESHABLE_AUTH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/refresh",
  "/api/auth/logout"
]);

let inFlightRefresh: Promise<boolean> | null = null;

function isNonRefreshableAuthEndpoint(input: RequestInfo | URL): boolean {
  const rawUrl = input instanceof Request ? input.url : String(input);
  try {
    const parsed = new URL(rawUrl, "http://localhost");
    return NON_REFRESHABLE_AUTH_PATHS.has(parsed.pathname);
  } catch {
    return NON_REFRESHABLE_AUTH_PATHS.has(rawUrl);
  }
}

async function refreshSessionOnce(): Promise<boolean> {
  if (!inFlightRefresh) {
    inFlightRefresh = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include"
    })
      .then((res) => res.ok || res.status === 409)
      .catch(() => false)
      .finally(() => {
        inFlightRefresh = null;
      });
  }
  return inFlightRefresh;
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const retryInput = input instanceof Request ? input.clone() : input;

  const response = await fetch(input, {
    ...init,
    credentials: "include"
  });

  if (response.status !== 401 || isNonRefreshableAuthEndpoint(retryInput)) {
    return response;
  }

  const refreshed = await refreshSessionOnce();
  if (!refreshed) {
    return response;
  }

  return fetch(retryInput, {
    ...init,
    credentials: "include"
  });
}

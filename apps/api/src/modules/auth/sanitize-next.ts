export function sanitizeNextPath(
  rawPath: string | readonly string[] | null | undefined,
): string {
  const candidate = Array.isArray(rawPath) ? rawPath[0] : rawPath;
  if (typeof candidate !== "string" || candidate.length === 0)
    return "/dashboard";

  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\")
  ) {
    return "/dashboard";
  }

  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return "/dashboard";
    }
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (
      parsed.origin !== "http://localhost" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//") ||
      parsed.pathname.includes("\\")
    ) {
      return "/dashboard";
    }

    if (
      parsed.pathname.startsWith("/api/auth") ||
      parsed.pathname === "/login" ||
      parsed.pathname === "/register"
    ) {
      return "/dashboard";
    }

    const normalized = `${parsed.pathname}${parsed.search}`;
    if (new URL(normalized, "http://localhost").origin !== "http://localhost") {
      return "/dashboard";
    }

    return normalized;
  } catch {
    return "/dashboard";
  }
}

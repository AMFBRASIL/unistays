export function persistUploadUrl(data?: { url?: string | null; fullUrl?: string | null } | null): string | null {
  if (!data) return null;
  const relative = data.url?.trim() || "";
  const absolute = data.fullUrl?.trim() || "";
  if (relative.startsWith("/uploads/")) return relative;
  if (absolute) {
    try {
      const parsed = new URL(absolute);
      if (parsed.pathname.startsWith("/uploads/")) return parsed.pathname;
    } catch {
      // keep absolute URL below
    }
    if (/^https?:\/\//i.test(absolute)) return absolute;
  }
  return relative || absolute || null;
}

/** Resolve uploaded media paths so they work behind Vite proxy and in production. */
export function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const value = url.trim();
  if (!value) return undefined;
  if (
    value.startsWith("http://") ||
    value.startsWith("https://") ||
    value.startsWith("data:") ||
    value.startsWith("blob:")
  ) {
    return value;
  }
  if (value.startsWith("/")) return value;
  if (value.startsWith("uploads/")) return `/${value}`;
  return `/uploads/${value.replace(/^\/+/, "")}`;
}

export function getUserInitials(name?: string | null): string {
  if (!name?.trim()) return "U";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return name.trim().substring(0, 2).toUpperCase();
}

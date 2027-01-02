/** Any origin does: it only has to stay the same while a path is resolved. */
const PATH_BASE = "https://app.invalid";

/** Not places to land after signing in. A group's page may be "/login-league". */
const NOT_PAGES = ["/api", "/login", "/login-failed", "/signup"];

/**
 * Where a sign-in may return to: only paths on this site, anything else falls
 * back to `fallback`. The value is resolved the way a browser does it and the
 * result is what gets used: browsers drop the tab in `/<tab>/evil.example`, and
 * `/..//evil.example` resolves to `//evil.example`. The shared sign-in package
 * (cards-core) does the same in `safePath`.
 */
export function safeRedirectPath(
  next: string | null | undefined,
  fallback = "/my-fixtures",
): string {
  if (!next?.startsWith("/")) return fallback;
  let url: URL;
  try {
    url = new URL(next, PATH_BASE);
  } catch {
    return fallback;
  }
  const { origin, pathname, search, hash } = url;
  if (origin !== PATH_BASE || pathname.startsWith("//")) return fallback;
  if (NOT_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`)))
    return fallback;
  return pathname + search + hash;
}

export function authHref(
  path: "/login" | "/signup",
  next?: string | null,
  extras?: { email?: string; name?: string },
): string {
  const params = new URLSearchParams();
  if (next) params.set("next", next);
  if (extras?.email) params.set("email", extras.email);
  if (extras?.name) params.set("name", extras.name);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Pages for signed-out visitors only; signed-in users are sent to the app. */
export const GUEST_ONLY_ROUTES = ["/login", "/signup", "/forgot-password"];

/** Always reachable: emailed links must work whether or not someone is signed in. */
export const OPEN_ROUTES = ["/auth/confirm"];

/** Routes that authenticate themselves (cron jobs use CRON_SECRET). */
export const SELF_AUTHENTICATED_PREFIXES = ["/api/cron/"];

export function matchesRoute(pathname: string, routes: readonly string[]) {
  return routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/**
 * Returns `next` if it is a same-site path, otherwise `fallback`.
 * Rejects absolute URLs and protocol-relative paths ("//evil.com", "/\\evil.com")
 * so redirects can't be pointed at another site.
 */
export function safeNextPath(next: unknown, fallback = "/"): string {
  if (typeof next !== "string" || !next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (matchesRoute(next.split("?")[0], GUEST_ONLY_ROUTES)) return fallback;
  return next;
}

/**
 * Messages for the `?error=` / `?notice=` codes the auth routes put in URLs.
 * Only known codes are shown, so a crafted link can't put arbitrary text on
 * the login page.
 */
export const AUTH_NOTICES = {
  confirmed: { kind: "success", text: "Your email is confirmed. Sign in to continue." },
  password_updated: { kind: "success", text: "Your password has been updated." },
  link_invalid: {
    kind: "error",
    text: "That link is invalid or has expired. If you just confirmed your email, sign in below; otherwise request a new link.",
  },
  reset_link_invalid: {
    kind: "error",
    text: "That reset link is invalid or has expired. Request a new one below, and open it in the same browser.",
  },
  reset_session_missing: {
    kind: "error",
    text: "Your reset link has expired. Request a new one below.",
  },
} as const;

export type AuthNoticeCode = keyof typeof AUTH_NOTICES;

export function getAuthNotice(code: unknown) {
  if (typeof code !== "string" || !Object.hasOwn(AUTH_NOTICES, code)) return null;
  return AUTH_NOTICES[code as AuthNoticeCode];
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  GUEST_ONLY_ROUTES,
  OPEN_ROUTES,
  SELF_AUTHENTICATED_PREFIXES,
  matchesRoute,
} from "@/lib/auth-routes";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (SELF_AUTHENTICATED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refreshes the session cookie when needed. Do not put code between
  // createServerClient and getUser.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Emailed links (confirmation, password reset, email change) must work
  // whether or not someone is already signed in.
  if (matchesRoute(pathname, OPEN_ROUTES)) {
    return supabaseResponse;
  }

  const isGuestOnly = matchesRoute(pathname, GUEST_ONLY_ROUTES);

  if (!user) {
    if (isGuestOnly) return supabaseResponse;

    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const url = request.nextUrl.clone();
    url.search = "";
    if (pathname === "/reset-password") {
      // Reached without the session a reset link creates.
      url.pathname = "/forgot-password";
      url.searchParams.set("error", "reset_session_missing");
    } else {
      url.pathname = "/login";
      if (pathname !== "/") url.searchParams.set("next", `${pathname}${search}`);
    }
    return redirectWithCookies(url, supabaseResponse);
  }

  if (isGuestOnly) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return redirectWithCookies(url, supabaseResponse);
  }

  return supabaseResponse;
}

/** Redirects while keeping any session cookies Supabase just refreshed. */
function redirectWithCookies(url: URL, from: NextResponse) {
  const response = NextResponse.redirect(url);
  from.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

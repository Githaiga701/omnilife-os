import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath, type AuthNoticeCode } from "@/lib/auth-routes";

const emailOtpTypes = new Set<string>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

/**
 * Landing page for links in Supabase emails (confirm signup, reset password,
 * change email). Supports both the PKCE `?code=` links Supabase sends by
 * default and `?token_hash=&type=` links from customised email templates.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  // Older confirmation emails asked to land on /login; send them into the app instead.
  const requested = searchParams.get("next");
  const nextPath = safeNextPath(requested === "/login" ? "/" : requested);
  const isReset = nextPath.startsWith("/reset-password") || searchParams.get("type") === "recovery";

  const fail = (code: AuthNoticeCode) => {
    const url = new URL(isReset ? "/forgot-password" : "/login", origin);
    url.searchParams.set("error", code);
    return NextResponse.redirect(url);
  };
  const failure: AuthNoticeCode = isReset ? "reset_link_invalid" : "link_invalid";

  // Supabase redirects here with ?error=... when a link has expired or was already used.
  if (searchParams.get("error") || searchParams.get("error_code")) {
    return fail(failure);
  }

  const supabase = await createClient();
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL(nextPath, origin));
      console.warn("[auth/confirm] code exchange failed:", error.code ?? error.message);
    } else if (tokenHash && type && emailOtpTypes.has(type)) {
      const { error } = await supabase.auth.verifyOtp({
        type: type as EmailOtpType,
        token_hash: tokenHash,
      });
      if (!error) return NextResponse.redirect(new URL(nextPath, origin));
      console.warn("[auth/confirm] OTP verification failed:", error.code ?? error.message);
    }
  } catch (error) {
    console.error("[auth/confirm]", error);
  }

  return fail(failure);
}

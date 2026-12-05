"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AuthError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { ensureUserRow } from "@/lib/auth";
import { safeNextPath } from "@/lib/auth-routes";

export type AuthResult = {
  error?: string;
  message?: string;
  /** Set when sign-in failed because the email isn't confirmed yet. */
  unconfirmedEmail?: string;
  /** Echoed back so the email field keeps its value after a failed attempt. */
  email?: string;
  name?: string;
};

const MIN_PASSWORD_LENGTH = 6;

const emailField = z.email("Enter a valid email address").max(320);
const passwordField = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(72, "Password must be at most 72 characters");

const SignupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100),
  email: emailField,
  password: passwordField,
});

const LoginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password"),
});

const ResetPasswordSchema = z
  .object({ password: passwordField, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    message: "The passwords don't match",
    path: ["confirmPassword"],
  });

const NETWORK_ERROR = "We couldn't reach the sign-in service. Check your connection and try again.";
const ALREADY_REGISTERED =
  "An account with this email already exists. Sign in, or use “Forgot password?” if you can't remember it.";

function firstIssue(error: z.ZodError) {
  return error.issues[0]?.message ?? "Please check the form and try again.";
}

function fields(formData: FormData, ...names: string[]) {
  return Object.fromEntries(names.map((name) => [name, formData.get(name) ?? ""]));
}

/** Turns Supabase auth errors into messages a person can act on. */
function describeAuthError(error: AuthError): string {
  switch (error.code) {
    case "invalid_credentials":
      return "Incorrect email or password.";
    case "user_already_exists":
    case "email_exists":
      return ALREADY_REGISTERED;
    case "weak_password":
      return error.message || "Choose a stronger password.";
    case "same_password":
      return "Choose a password that's different from your current one.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Wait a few minutes and try again.";
    case "email_address_invalid":
      return "That email address can't be used. Check it and try again.";
    case "signup_disabled":
      return "New sign-ups are turned off for this app.";
  }
  if (error.name === "AuthRetryableFetchError" || error.status === 0) return NETWORK_ERROR;
  return error.message || "Something went wrong. Please try again.";
}

/**
 * The site's public URL, for links in emails. Uses NEXT_PUBLIC_SITE_URL when
 * set, otherwise the host the person is using right now. VERCEL_URL is not
 * used: it is the per-deployment URL, which sits behind Vercel's login wall.
 */
async function getSiteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (explicit) return explicit.replace(/\/$/, "");

  const headersList = await headers();
  const host = headersList.get("x-forwarded-host") ?? headersList.get("host");
  if (host) {
    const protocol =
      headersList.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${protocol}://${host}`;
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return "http://localhost:3000";
}

export async function signup(_prev: AuthResult | undefined, formData: FormData): Promise<AuthResult> {
  const raw = fields(formData, "name", "email", "password");
  const echo = { name: String(raw.name), email: String(raw.email) };
  const parsed = SignupSchema.safeParse(raw);
  if (!parsed.success) return { ...echo, error: firstIssue(parsed.error) };
  const { name, email, password } = parsed.data;

  let hasSession = false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name },
        emailRedirectTo: `${await getSiteUrl()}/auth/confirm?next=/`,
      },
    });

    if (error) return { ...echo, error: describeAuthError(error) };
    if (!data.user) return { ...echo, error: "We couldn't create your account. Please try again." };

    // For an email that is already registered, Supabase returns a decoy user
    // with no identities (so sign-up can't be used to discover accounts) and
    // sends no email. Say so instead of waiting for an email that never comes.
    if (data.user.identities && data.user.identities.length === 0) {
      return { ...echo, error: ALREADY_REGISTERED };
    }

    hasSession = Boolean(data.session);
    if (hasSession) {
      await ensureUserRow(data.user, name);
    }
    // Without a session (email confirmation on), the row is created on first sign-in.
  } catch (error) {
    console.error("[signup]", error);
    return { ...echo, error: NETWORK_ERROR };
  }

  if (!hasSession) {
    return { message: `We've sent a confirmation link to ${email}. Open it to finish creating your account.` };
  }

  revalidatePath("/", "layout");
  redirect("/");
}

export async function login(_prev: AuthResult | undefined, formData: FormData): Promise<AuthResult> {
  const raw = fields(formData, "email", "password");
  const echo = { email: String(raw.email) };
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) return { ...echo, error: firstIssue(parsed.error) };
  const { email, password } = parsed.data;

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      if (error.code === "email_not_confirmed") {
        return {
          ...echo,
          error: "Confirm your email address before signing in. Check your inbox for the link.",
          unconfirmedEmail: email,
        };
      }
      return { ...echo, error: describeAuthError(error) };
    }
  } catch (error) {
    console.error("[login]", error);
    return { ...echo, error: NETWORK_ERROR };
  }

  revalidatePath("/", "layout");
  redirect(safeNextPath(formData.get("next")));
}

export async function resendConfirmation(_prev: AuthResult | undefined, formData: FormData): Promise<AuthResult> {
  const parsed = emailField.safeParse(formData.get("email") ?? "");
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: parsed.data,
      options: { emailRedirectTo: `${await getSiteUrl()}/auth/confirm?next=/` },
    });
    if (error) return { error: describeAuthError(error) };
  } catch (error) {
    console.error("[resendConfirmation]", error);
    return { error: NETWORK_ERROR };
  }
  return { message: `We've sent a new confirmation link to ${parsed.data}.` };
}

export async function requestPasswordReset(_prev: AuthResult | undefined, formData: FormData): Promise<AuthResult> {
  const echo = { email: String(formData.get("email") ?? "") };
  const parsed = emailField.safeParse(echo.email);
  if (!parsed.success) return { ...echo, error: firstIssue(parsed.error) };

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: `${await getSiteUrl()}/auth/confirm?next=/reset-password`,
    });
    // Don't reveal whether the email has an account; only surface errors the
    // person can do something about.
    if (error && (error.code?.startsWith("over_") || error.name === "AuthRetryableFetchError")) {
      return { ...echo, error: describeAuthError(error) };
    }
    if (error) console.warn("[requestPasswordReset]", error.code ?? error.message);
  } catch (error) {
    console.error("[requestPasswordReset]", error);
    return { ...echo, error: NETWORK_ERROR };
  }
  return {
    message: `If an account exists for ${parsed.data}, we've sent a link to reset the password. Open it in this browser.`,
  };
}

export async function updatePassword(_prev: AuthResult | undefined, formData: FormData): Promise<AuthResult> {
  const parsed = ResetPasswordSchema.safeParse(fields(formData, "password", "confirmPassword"));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) {
      if (error.name === "AuthSessionMissingError") {
        return { error: "Your reset link has expired. Request a new one from the sign-in page." };
      }
      return { error: describeAuthError(error) };
    }
  } catch (error) {
    console.error("[updatePassword]", error);
    return { error: NETWORK_ERROR };
  }

  revalidatePath("/", "layout");
  redirect("/?notice=password_updated");
}

export async function logout() {
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();
    if (error) console.warn("[logout]", error.code ?? error.message);
  } catch (error) {
    // Still send the person to the login page; the proxy treats them as signed
    // out once the session cookie is gone or invalid.
    console.error("[logout]", error);
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

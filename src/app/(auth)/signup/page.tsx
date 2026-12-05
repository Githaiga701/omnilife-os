"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup } from "@/app/actions/auth";
import { AuthCard, FormNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SignupPage() {
  const [state, formAction, pending] = useActionState(signup, undefined);

  return (
    <AuthCard title="Create Your OmniLife Account" description="Start managing your entire life in one place">
      {state?.message ? (
        <div className="space-y-4">
          <FormNotice kind="success">{state.message}</FormNotice>
          <p className="text-center text-sm text-muted-foreground">
            Didn&apos;t get it? Check your spam folder, or{" "}
            <Link href="/login" className="text-primary hover:underline">
              sign in
            </Link>{" "}
            to request a new link.
          </p>
        </div>
      ) : (
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Display Name</Label>
            <Input id="name" name="name" autoComplete="name" placeholder="Your name" key={state?.name ?? ""} defaultValue={state?.name} required maxLength={100} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" key={state?.email ?? ""} defaultValue={state?.email} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              required
              minLength={6}
              maxLength={72}
              aria-describedby="password-hint"
            />
            <p id="password-hint" className="text-xs text-muted-foreground">Minimum 6 characters</p>
          </div>
          {state?.error && <FormNotice kind="error">{state.error}</FormNotice>}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Creating account..." : "Create Account"}
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm">
        Already have an account?{" "}
        <Link href="/login" className="text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}

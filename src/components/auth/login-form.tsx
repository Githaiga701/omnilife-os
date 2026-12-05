"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, resendConfirmation } from "@/app/actions/auth";
import { FormNotice } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(login, undefined);
  const [resendState, resendAction, resending] = useActionState(resendConfirmation, undefined);

  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" key={state?.email ?? ""} defaultValue={state?.email} required />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-xs text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            required
          />
        </div>
        {state?.error && <FormNotice kind="error">{state.error}</FormNotice>}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Signing in..." : "Sign In"}
        </Button>
      </form>

      {state?.unconfirmedEmail && (
        <form action={resendAction} className="space-y-2">
          <input type="hidden" name="email" value={state.unconfirmedEmail} />
          <Button type="submit" variant="outline" className="w-full" disabled={resending}>
            {resending ? "Sending..." : "Resend confirmation email"}
          </Button>
          {resendState?.error && <FormNotice kind="error">{resendState.error}</FormNotice>}
          {resendState?.message && <FormNotice kind="success">{resendState.message}</FormNotice>}
        </form>
      )}
    </div>
  );
}

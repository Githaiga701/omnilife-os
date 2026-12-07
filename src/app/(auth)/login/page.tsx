import Link from "next/link";
import { AuthCard, FormNotice } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";
import { getAuthNotice, safeNextPath } from "@/lib/auth-routes";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const notice = getAuthNotice(params.error ?? params.notice);
  const next = safeNextPath(params.next, "");

  return (
    <AuthCard title="Welcome Back to OmniLife OS" description="Sign in to access your life dashboard">
      <div className="space-y-4">
        {notice && <FormNotice kind={notice.kind}>{notice.text}</FormNotice>}
        <LoginForm next={next || undefined} />
        <p className="text-center text-sm">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="text-primary hover:underline">
            Sign up
          </Link>
        </p>
      </div>
    </AuthCard>
  );
}

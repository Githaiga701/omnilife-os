import Link from "next/link";
import { AuthCard, FormNotice } from "@/components/auth/auth-card";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { getAuthNotice } from "@/lib/auth-routes";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const notice = getAuthNotice((await searchParams).error);

  return (
    <AuthCard title="Reset your password" description="We'll email you a link to choose a new password">
      <div className="space-y-4">
        {notice && <FormNotice kind={notice.kind}>{notice.text}</FormNotice>}
        <ForgotPasswordForm />
        <p className="text-center text-sm">
          Remembered it?{" "}
          <Link href="/login" className="text-primary hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </AuthCard>
  );
}

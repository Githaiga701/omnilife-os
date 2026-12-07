import { AuthCard } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

// Reached from the emailed reset link, which signs the person in first; the
// proxy sends anyone without a session back to /forgot-password.
export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" description="You'll stay signed in after saving it">
      <ResetPasswordForm />
    </AuthCard>
  );
}

import type { Metadata } from "next";
import { MailCheck } from "lucide-react";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Verify your email" };

export default function VerifyEmailPage() {
  return (
    <AuthPanel eyebrow="One last step" title="Check your email." description="Use the confirmation link from Supabase Auth to verify your address and finish setting up your account.">
      <div className="mb-6 flex items-start gap-3 rounded-md border border-info/25 bg-info/5 p-4 text-sm leading-6">
        <MailCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <p>The link returns to Brintellio to confirm your session. If it has expired, request another verification email below.</p>
      </div>
      <AuthForm kind="verify" />
    </AuthPanel>
  );
}

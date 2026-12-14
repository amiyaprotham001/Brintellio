import type { Metadata } from "next";
import { MailCheck } from "lucide-react";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { getSafeNextPath } from "@/lib/auth/schemas";

export const metadata: Metadata = { title: "Verify your email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AuthPanel eyebrow="One last step" title="Check your email." description="Use the confirmation link from Supabase Auth to verify your address and finish setting up your account.">
      <div className="mb-6 flex items-start gap-3 rounded-md border border-info/25 bg-info/5 p-4 text-sm leading-6">
        <MailCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <p>The link returns to Brintellio to confirm your session. If it does not work, try opening it in the browser where you registered, or request another email below.</p>
      </div>
      <AuthForm kind="verify" nextPath={getSafeNextPath(next)} />
    </AuthPanel>
  );
}

import type { Metadata } from "next";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { redirectSignedInUser } from "../auth-routes";

export const metadata: Metadata = { title: "Forgot password" };
export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await redirectSignedInUser();
  const { notice } = await searchParams;
  return (
    <AuthPanel eyebrow="Account recovery" title="Reset your password." description="Enter the email address on your account. If it matches, Supabase Auth will send a secure reset link.">
      {notice === "reset-link-expired" && <p role="alert" className="mb-5 rounded-md border border-warning/30 bg-warning/5 px-3 py-2.5 text-sm leading-5">That reset link is invalid or expired. Request a new one below.</p>}
      {notice === "reset-link-required" && <p role="alert" className="mb-5 rounded-md border border-warning/30 bg-warning/5 px-3 py-2.5 text-sm leading-5">Open the password reset link from your email before choosing a new password.</p>}
      <AuthForm kind="forgot" />
    </AuthPanel>
  );
}

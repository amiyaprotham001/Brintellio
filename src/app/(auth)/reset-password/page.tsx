import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { hasSignedInUser } from "../auth-routes";

export const metadata: Metadata = { title: "Choose a new password" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  if (!(await hasSignedInUser())) redirect("/forgot-password?notice=reset-link-required");

  return (
    <AuthPanel eyebrow="Secure your account" title="Choose a new password." description="Set a new password for your account. Use at least 8 characters and avoid reusing a password from another service.">
      <AuthForm kind="reset" />
    </AuthPanel>
  );
}

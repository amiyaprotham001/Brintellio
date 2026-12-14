import type { Metadata } from "next";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { redirectSignedInUser } from "../auth-routes";
import { getSafeNextPath } from "@/lib/auth/schemas";

export const metadata: Metadata = { title: "Forgot password" };
export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ notice?: string; next?: string }> }) {
  const { notice, next } = await searchParams;
  const nextPath = getSafeNextPath(next);
  if (notice !== "reset-link-expired" && notice !== "reset-link-required" && notice !== "auth-unavailable") await redirectSignedInUser(nextPath);
  return (
    <AuthPanel eyebrow="Account recovery" title="Reset your password." description="Enter your email address to request a reset link. Delivery depends on this deployment's account service.">
      {notice === "reset-link-expired" && <p role="alert" className="mb-5 rounded-md border border-warning/30 bg-warning/5 px-3 py-2.5 text-sm leading-5">That reset link could not be confirmed. It may have expired. Request a new one below.</p>}
      {notice === "reset-link-required" && <p role="alert" className="mb-5 rounded-md border border-warning/30 bg-warning/5 px-3 py-2.5 text-sm leading-5">Open a password reset link or sign in before choosing a new password.</p>}
      {notice === "auth-unavailable" && <p role="alert" className="mb-5 rounded-md border border-warning/30 bg-warning/5 px-3 py-2.5 text-sm leading-5">The account service is unavailable. Try requesting another reset link when it is available.</p>}
      <p className="mb-5 text-sm leading-6 text-muted-foreground">If a reset link does not work, try opening it in the browser where you requested it, or request a new link.</p>
      <AuthForm kind="forgot" nextPath={nextPath} />
    </AuthPanel>
  );
}

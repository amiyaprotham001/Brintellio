import type { Metadata } from "next";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { redirectSignedInUser } from "../auth-routes";
import { getSafeNextPath } from "@/lib/auth/schemas";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; notice?: string }> }) {
  const params = await searchParams;
  if (params.notice !== "verification-failed" && params.notice !== "auth-unavailable" && params.notice !== "account-deletion-requested") await redirectSignedInUser(params.next);
  const nextPath = getSafeNextPath(params.next);
  const notice = params.notice === "verification-failed"
    ? "That verification link could not be confirmed. Request a new link or try signing in again."
    : params.notice === "auth-unavailable"
      ? "The account service is unavailable. Try again when it is available."
      : params.notice === "account-deletion-requested"
        ? "Your account deletion request is queued. You have been signed out; private data cleanup will continue in the background."
        : params.notice === "signed-out"
          ? "You have been signed out."
          : undefined;

  return (
    <AuthPanel eyebrow="Welcome back" title="Sign in to your space." description="Continue with the email address and password connected to your Brintellio account.">
      {notice && <p role="alert" className="mb-5 rounded-md border border-warning/30 bg-warning/5 px-3 py-2.5 text-sm leading-5">{notice}</p>}
      <AuthForm kind="login" nextPath={nextPath} />
    </AuthPanel>
  );
}

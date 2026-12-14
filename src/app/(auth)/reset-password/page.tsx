import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { hasSignedInUser } from "../auth-routes";
import { getSafeNextPath } from "@/lib/auth/schemas";

export const metadata: Metadata = { title: "Choose a new password" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const nextPath = getSafeNextPath((await searchParams).next);
  if (!(await hasSignedInUser())) {
    const nextQuery = nextPath === "/app" ? "" : `&next=${encodeURIComponent(nextPath)}`;
    redirect(`/forgot-password?notice=reset-link-required${nextQuery}`);
  }

  return (
    <AuthPanel eyebrow="Account password" title="Choose a new password." description="Update the password for your signed-in account. Use at least 8 characters and avoid reusing a password from another service.">
      <AuthForm kind="reset" nextPath={nextPath} />
    </AuthPanel>
  );
}

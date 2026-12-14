import type { Metadata } from "next";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { redirectSignedInUser } from "../auth-routes";
import { getSafeNextPath } from "@/lib/auth/schemas";
import { isPublicRegistrationOpen, registrationClosedMessage } from "@/lib/auth/registration-readiness";
import Link from "next/link";

export const metadata: Metadata = { title: "Registration status" };
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  await redirectSignedInUser(next);
  const safeNext = getSafeNextPath(next);
  if (!isPublicRegistrationOpen()) return (
    <AuthPanel eyebrow="Account access" title="Registration is closed" description={registrationClosedMessage}>
      <Link href={safeNext === "/app" ? "/login" : `/login?next=${encodeURIComponent(safeNext)}`} className="text-sm font-medium text-primary underline underline-offset-4">Sign in to an existing account</Link>
    </AuthPanel>
  );

  return (
    <AuthPanel eyebrow="Start with clarity" title="Create your account." description="Set up your account to continue to a more considered information workspace.">
      <AuthForm kind="register" nextPath={safeNext} />
    </AuthPanel>
  );
}

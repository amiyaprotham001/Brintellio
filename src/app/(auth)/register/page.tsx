import type { Metadata } from "next";
import { AuthPanel } from "@/components/auth/auth-panel";
import { AuthForm } from "@/components/auth/auth-form";
import { redirectSignedInUser } from "../auth-routes";
import { getSafeNextPath } from "@/lib/auth/schemas";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  await redirectSignedInUser(next);

  return (
    <AuthPanel eyebrow="Start with clarity" title="Create your account." description="Set up your account to continue to a more considered information workspace.">
      <AuthForm kind="register" nextPath={getSafeNextPath(next)} />
    </AuthPanel>
  );
}

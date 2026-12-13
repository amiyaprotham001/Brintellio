import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AudioPlayer, AudioProvider } from "@/components/audio";
import { ApplicationShell, type ShellAccountProfile } from "@/components/shell/application-shell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ProductLayout({ children }: { children: ReactNode }) {
  let authenticated = false;
  let userEmail: string | null = null;
  let accountProfile: ShellAccountProfile | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data: { user }, error } = await supabase.auth.getUser();
      authenticated = Boolean(user && !error);
      if (user && !error) {
        userEmail = user.email ?? null;
        accountProfile = {
          email: user.email ?? null,
          emailVerified: Boolean(user.email_confirmed_at),
          fullName: typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.length <= 100 ? user.user_metadata.full_name : "",
        };
      }
    }
  } catch {
    authenticated = false;
  }
  if (!authenticated) redirect("/login?next=%2Fapp");

  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={200}>
      <AudioProvider>
        <ApplicationShell player={<AudioPlayer />} userEmail={userEmail} accountProfile={accountProfile}>{children}</ApplicationShell>
      </AudioProvider>
    </TooltipProvider>
  );
}

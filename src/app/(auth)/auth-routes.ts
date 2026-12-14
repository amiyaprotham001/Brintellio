import { redirect } from "next/navigation";
import { getSafeNextPath } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function redirectSignedInUser(nextPath?: string) {
  let signedIn = false;
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return;
    const { data: { user }, error } = await supabase.auth.getUser();
    signedIn = Boolean(user && !error);
  } catch { return; }
  if (signedIn) redirect(getSafeNextPath(nextPath));
}

export async function hasSignedInUser() {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return false;
    const { data: { user }, error } = await supabase.auth.getUser();
    return Boolean(user && !error);
  } catch {
    return false;
  }
}

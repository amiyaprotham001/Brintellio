import { redirect } from "next/navigation";
import { getSafeNextPath } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function redirectSignedInUser(nextPath?: string) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return;

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) redirect(getSafeNextPath(nextPath));
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
  }
}

export async function hasSignedInUser() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;

  try {
    const { data: { user }, error } = await supabase.auth.getUser();
    return Boolean(user && !error);
  } catch {
    return false;
  }
}

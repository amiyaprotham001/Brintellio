import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function hasSupabaseConfig() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components cannot write cookies; middleware refreshes the session cookie.
        }
      },
    },
  });
}

export function getAuthCallbackUrl(next: string) {
  const baseUrl = process.env.APP_BASE_URL;
  if (!baseUrl) return null;

  try {
    const origin = new URL(baseUrl);
    if (origin.protocol !== "https:" && origin.hostname !== "localhost") return null;
    return new URL(`/auth/callback?next=${encodeURIComponent(next)}`, origin.origin).toString();
  } catch {
    return null;
  }
}

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseCookieOptions } from "./cookie-options";

export function hasSupabaseConfig() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && getSupabasePublicKey());
}

function getSupabasePublicKey() {
  return process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = getSupabasePublicKey();
  if (!url || !publicKey) return null;

  const cookieStore = await cookies();
  return createServerClient(url, publicKey, {
    cookieOptions: getSupabaseCookieOptions(),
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
    const localDevelopmentOrigin = process.env.NODE_ENV !== "production"
      && origin.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
    if ((origin.protocol !== "https:" && !localDevelopmentOrigin) || origin.username || origin.password) return null;
    return new URL(`/auth/callback?next=${encodeURIComponent(next)}`, origin.origin).toString();
  } catch {
    return null;
  }
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseCookieOptions } from "./cookie-options";
import { getSafeNextPath } from "../auth/return-path";

function isProtectedPath(pathname: string) {
  return pathname === "/app" || pathname.startsWith("/app/");
}

function redirectToLogin(request: NextRequest, unavailable = false) {
  const url = request.nextUrl.clone();
  // HTTP requests do not include browser URL fragments.
  const destination = getSafeNextPath(`${url.pathname}${url.search}`);
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", destination);
  if (unavailable) url.searchParams.set("notice", "auth-unavailable");
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function nextPageResponse(request: NextRequest, protectedPath: boolean) {
  const headers = new Headers(request.headers);
  if (protectedPath) headers.set("x-brintellio-return-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  else headers.delete("x-brintellio-return-path");
  const response = NextResponse.next({ request: { headers } });
  if (protectedPath) response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function updateSupabaseSession(request: NextRequest) {
  const protectedPath = isProtectedPath(request.nextUrl.pathname);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !publicKey) return protectedPath ? redirectToLogin(request) : nextPageResponse(request, false);

  let response = nextPageResponse(request, protectedPath);
  try {
    const supabase = createServerClient(url, publicKey, {
      cookieOptions: getSupabaseCookieOptions(),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = nextPageResponse(request, protectedPath);
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });

    const { data: { user }, error } = await supabase.auth.getUser();
    if (protectedPath && (error || !user)) {
      const unavailable = Boolean(error && (error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500));
      const redirect = redirectToLogin(request, unavailable);
      response.cookies.getAll().forEach(({ name, value, ...options }) => redirect.cookies.set(name, value, options));
      return redirect;
    }
    return response;
  } catch {
    if (!protectedPath) return response;
    const redirect = redirectToLogin(request, true);
    response.cookies.getAll().forEach(({ name, value, ...options }) => redirect.cookies.set(name, value, options));
    return redirect;
  }
}

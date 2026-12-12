import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseCookieOptions } from "./cookie-options";

function isProtectedPath(pathname: string) {
  return pathname === "/app" || pathname.startsWith("/app/");
}

function redirectToLogin(request: NextRequest) {
  const url = request.nextUrl.clone();
  const destination = `${url.pathname}${url.search}`;
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", destination);
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function nextPageResponse(request: NextRequest, protectedPath: boolean) {
  const response = NextResponse.next({ request });
  if (protectedPath) response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function updateSupabaseSession(request: NextRequest) {
  const protectedPath = isProtectedPath(request.nextUrl.pathname);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return protectedPath ? redirectToLogin(request) : nextPageResponse(request, false);

  let response = nextPageResponse(request, protectedPath);
  const supabase = createServerClient(url, anonKey, {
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
    const redirect = redirectToLogin(request);
    response.cookies.getAll().forEach(({ name, value, ...options }) => redirect.cookies.set(name, value, options));
    return redirect;
  }
  return response;
}

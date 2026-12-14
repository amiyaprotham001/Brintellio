import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getSafeNextPath } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const supportedOtpTypes: EmailOtpType[] = ["signup", "recovery"];

function redirectWithoutCaching(destination: URL) {
  return NextResponse.redirect(destination, {
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const nextPath = getSafeNextPath(searchParams.get("next"));
  const destination = new URL(nextPath, request.url);
  function unavailableResponse() {
    if (destination.pathname === "/reset-password") {
      const recovery = new URL("/forgot-password?notice=auth-unavailable", request.url);
      const returnPath = getSafeNextPath(destination.searchParams.get("next"));
      if (returnPath !== "/app") recovery.searchParams.set("next", returnPath);
      return redirectWithoutCaching(recovery);
    }
    const login = new URL("/login?notice=auth-unavailable", request.url);
    if (nextPath !== "/app") login.searchParams.set("next", nextPath);
    return redirectWithoutCaching(login);
  }

  let verified = false;
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return unavailableResponse();
    const code = searchParams.get("code");
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error && (error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500)) return unavailableResponse();
      verified = !error;
    } else {
      const tokenHash = searchParams.get("token_hash");
      const type = searchParams.get("type") as EmailOtpType | null;
      if (tokenHash && type && supportedOtpTypes.includes(type)) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        if (error && (error.status === 0 || error.status === 429 || (error.status ?? 0) >= 500)) return unavailableResponse();
        verified = !error;
      }
    }
  } catch {
    return unavailableResponse();
  }

  if (verified) return redirectWithoutCaching(new URL(nextPath, request.url));
  if (destination.pathname === "/reset-password") {
    const recovery = new URL("/forgot-password?notice=reset-link-expired", request.url);
    const returnPath = getSafeNextPath(destination.searchParams.get("next"));
    if (returnPath !== "/app") recovery.searchParams.set("next", returnPath);
    return redirectWithoutCaching(recovery);
  }
  const login = new URL("/login?notice=verification-failed", request.url);
  if (nextPath !== "/app") login.searchParams.set("next", nextPath);
  return redirectWithoutCaching(login);
}

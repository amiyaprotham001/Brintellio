import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getSafeNextPath } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const supportedOtpTypes: EmailOtpType[] = ["signup", "recovery"];

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const nextPath = getSafeNextPath(searchParams.get("next"));
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.redirect(new URL("/login?notice=auth-unavailable", request.url));

  let verified = false;
  try {
    const code = searchParams.get("code");
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      verified = !error;
    } else {
      const tokenHash = searchParams.get("token_hash");
      const type = searchParams.get("type") as EmailOtpType | null;
      if (tokenHash && type && supportedOtpTypes.includes(type)) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        verified = !error;
      }
    }
  } catch {
    verified = false;
  }

  if (verified) return NextResponse.redirect(new URL(nextPath, request.url));
  if (nextPath === "/reset-password") return NextResponse.redirect(new URL("/forgot-password?notice=reset-link-expired", request.url));
  return NextResponse.redirect(new URL("/login?notice=verification-failed", request.url));
}

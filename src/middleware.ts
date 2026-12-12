import type { NextRequest } from "next/server";
import { updateSupabaseSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSupabaseSession(request);
}

export const config = {
  matcher: ["/app/:path*", "/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/auth/callback"],
};

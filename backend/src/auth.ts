import { createClient } from "@supabase/supabase-js";
import type { MiddlewareHandler } from "hono";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { AppEnv } from "./types.js";

export type TokenVerification =
  | { authenticated: true; actorId: string }
  | { authenticated: false; unavailable: boolean };

export type TokenVerifier = (token: string) => Promise<TokenVerification>;

export function createSupabaseTokenVerifier(config: AppConfig, fetcher: typeof fetch = fetch): TokenVerifier | null {
  if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) return null;

  const authClient = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => fetcher(input, {
        ...init,
        signal: AbortSignal.timeout(config.SUPABASE_AUTH_TIMEOUT_MS),
      }),
    },
  });

  return async (token) => {
    try {
      const { data, error } = await authClient.auth.getUser(token);
      if (error) {
        const status = error.status ?? 0;
        return { authenticated: false, unavailable: status === 0 || status === 429 || status >= 500 };
      }

      const user = data.user;
      const banExpiresAt = user?.banned_until ? Date.parse(user.banned_until) : Number.NaN;
      if (user?.app_metadata?.account_deletion_pending === true || banExpiresAt > Date.now()) {
        return { authenticated: false, unavailable: false };
      }

      const parsedId = z.string().uuid().safeParse(user?.id);
      return parsedId.success
        ? { authenticated: true, actorId: parsedId.data }
        : { authenticated: false, unavailable: false };
    } catch {
      return { authenticated: false, unavailable: true };
    }
  };
}

export function createAuthenticationMiddleware(verifier: TokenVerifier | null): MiddlewareHandler<AppEnv> {
  return async (context, next) => {
    if (!verifier) {
      return context.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is not configured", requestId: context.get("requestId") } }, 503);
    }

    const authorization = context.req.header("authorization") ?? "";
    const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
    const token = match?.[1];
    if (!token || token.length > 8_192) {
      return context.json({ error: { code: "UNAUTHENTICATED", message: "A valid bearer token is required", requestId: context.get("requestId") } }, 401);
    }

    const result = await verifier(token);
    if (!result.authenticated) {
      if (result.unavailable) {
        return context.json({ error: { code: "AUTH_UNAVAILABLE", message: "Authentication is temporarily unavailable", requestId: context.get("requestId") } }, 503);
      }
      return context.json({ error: { code: "UNAUTHENTICATED", message: "A valid bearer token is required", requestId: context.get("requestId") } }, 401);
    }

    context.set("actor", { id: result.actorId });
    await next();
  };
}

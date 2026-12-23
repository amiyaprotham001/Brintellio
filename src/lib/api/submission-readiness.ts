import "server-only";
import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ProductTask = "research" | "verify";

function backendOrigin() {
  const configured = process.env.BACKEND_API_ORIGIN;
  if (!configured) return null;
  try {
    const origin = new URL(configured);
    const localHttp = process.env.NODE_ENV !== "production" && origin.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
    if ((origin.protocol !== "https:" && !localHttp) || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash) return null;
    return origin.origin;
  } catch {
    return null;
  }
}

export async function canSubmitProductTask(feature: ProductTask) {
  if (process.env.NODE_ENV === "development"
    && process.env.BRINTELLIO_PLAYWRIGHT_TASK_FIXTURES === "1"
    && process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:3201"
    && (await headers()).get("x-brintellio-test-task-fixture") === "1") return true;

  const origin = backendOrigin();
  if (!origin) return false;

  try {
    const client = await createSupabaseServerClient();
    if (!client) return false;
    const { data: userData, error: userError } = await client.auth.getUser();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const user = userData.user;
    const session = sessionData.session;
    if (userError || sessionError || !user || !session?.access_token || session.user.id !== user.id) return false;

    const response = await fetch(`${origin}/api/v1/${feature}/capabilities`, {
      headers: { accept: "application/json", authorization: `Bearer ${session.access_token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok || !response.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return false;
    const payload: unknown = await response.json();
    return typeof payload === "object" && payload !== null && "data" in payload
      && typeof payload.data === "object" && payload.data !== null && "enabled" in payload.data
      && payload.data.enabled === true;
  } catch {
    return false;
  }
}

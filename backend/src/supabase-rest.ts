import type { AppConfig } from "./config.js";

export type RestResult =
  | { ok: true; data: unknown }
  | { ok: false; status: number };

export async function supabaseRestRequest(
  config: AppConfig,
  token: string,
  table: "personal_workspaces" | "projects",
  query: Record<string, string>,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; returnRepresentation?: boolean },
  fetcher: typeof fetch = fetch,
): Promise<RestResult> {
  if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) return { ok: false, status: 503 };

  const url = new URL(`/rest/v1/${table}`, config.SUPABASE_URL);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

  try {
    const response = await fetcher(url, {
      method: options.method ?? "GET",
      headers: {
        apikey: config.SUPABASE_ANON_KEY,
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...(options.returnRepresentation ? { prefer: "return=representation" } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(config.SUPABASE_REST_TIMEOUT_MS),
    });

    if (!response.ok) return { ok: false, status: response.status };
    if (response.status === 204) return { ok: true, data: null };
    return { ok: true, data: await response.json() };
  } catch {
    return { ok: false, status: 0 };
  }
}

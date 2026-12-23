import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../../src/config.js";
import { SupabaseAccountDeletionProvider } from "../../src/supabase-account-deletion.js";

const ownerId = "20000000-0000-4000-8000-000000000002";
const workspaceId = "30000000-0000-4000-8000-000000000003";
const assetId = "40000000-0000-4000-8000-000000000004";
const config = loadConfig({
  NODE_ENV: "test",
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_ANON_KEY: "public-test-key",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-test-secret-key",
});

describe("Supabase account deletion provider", () => {
  it("recursively removes all objects in an owner's private storage prefix", async () => {
    const listedPrefixes: string[] = [];
    const removed: string[][] = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("/object/list/brintellio-private-assets")) {
        const body = JSON.parse(String(init?.body)) as { prefix: string };
        listedPrefixes.push(body.prefix);
        const entries = body.prefix === ownerId
          ? [{ name: workspaceId, id: null }]
          : body.prefix === `${ownerId}/${workspaceId}`
            ? [{ name: assetId, id: null }]
            : [{ name: "audio.mp3", id: "object-a" }, { name: "transcript.json", id: "object-b" }];
        return Response.json(entries);
      }
      if (init?.method === "DELETE") {
        removed.push((JSON.parse(String(init.body)) as { prefixes: string[] }).prefixes);
        return Response.json([]);
      }
      throw new Error(`unexpected storage request: ${url.pathname}`);
    });
    const provider = new SupabaseAccountDeletionProvider(config, fetcher);

    await provider.deleteOwnerObjects(ownerId);

    expect(listedPrefixes).toEqual([ownerId, `${ownerId}/${workspaceId}`, `${ownerId}/${workspaceId}/${assetId}`]);
    expect(removed).toEqual([[
      `${ownerId}/${workspaceId}/${assetId}/audio.mp3`,
      `${ownerId}/${workspaceId}/${assetId}/transcript.json`,
    ]]);
    for (const [, init] of fetcher.mock.calls) {
      expect(new Headers(init?.headers).get("apikey")).toBe("server-only-test-secret-key");
    }
  });

  it("marks Auth metadata and bans the user before cleanup starts", async () => {
    const updates: Array<{ method: string; body: Record<string, unknown> }> = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith(`/admin/users/${ownerId}`) && init?.method === "GET") {
        return Response.json({ user: { id: ownerId, app_metadata: { role: "user" } } });
      }
      if (url.pathname.endsWith(`/admin/users/${ownerId}`) && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        updates.push({ method: init.method, body });
        return Response.json({ user: { id: ownerId, app_metadata: body.app_metadata } });
      }
      throw new Error(`unexpected auth request: ${init?.method} ${url.pathname}`);
    });
    const provider = new SupabaseAccountDeletionProvider(config, fetcher);

    await provider.blockUser(ownerId);

    expect(updates).toEqual([{
      method: "PUT",
      body: { app_metadata: { role: "user", account_deletion_pending: true }, ban_duration: "876000h" },
    }]);
  });
});

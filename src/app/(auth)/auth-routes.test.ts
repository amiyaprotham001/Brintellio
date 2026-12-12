import { afterEach, describe, expect, it, vi } from "vitest";
import { redirectSignedInUser } from "./auth-routes";

const auth = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: auth.createSupabaseServerClient }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("redirect"), { digest: path });
  },
}));

afterEach(() => vi.clearAllMocks());

describe("authenticated auth-page redirects", () => {
  it("returns signed-in users to a safe requested destination", async () => {
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) } });

    await expect(redirectSignedInUser("/app/library?type=document&page=2")).rejects.toMatchObject({ digest: "/app/library?type=document&page=2" });
  });

  it("uses the default destination when the requested path is unsafe", async () => {
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) } });

    await expect(redirectSignedInUser("//attacker.example/collect")).rejects.toMatchObject({ digest: "/app" });
  });
});

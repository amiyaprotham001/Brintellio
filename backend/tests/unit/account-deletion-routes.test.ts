import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";

const config = loadConfig({ NODE_ENV: "test" });
const verifyAccessToken = async (token: string) => token === "valid-token"
  ? { authenticated: true as const, actorId: "10000000-0000-4000-8000-000000000001" }
  : { authenticated: false as const, unavailable: false };

describe("account deletion route", () => {
  it("queues deletion only for the authenticated owner with explicit confirmation", async () => {
    const request = vi.fn().mockResolvedValue({ id: "20000000-0000-4000-8000-000000000002", status: "queued" });
    const app = createApp({ config, verifyAccessToken, accountDeletionService: { request } });
    const response = await app.request("/api/v1/account/deletion", {
      method: "POST",
      headers: { authorization: "Bearer valid-token", "content-type": "application/json" },
      body: JSON.stringify({ confirmation: "DELETE MY ACCOUNT" }),
    });
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ data: { requestId: "20000000-0000-4000-8000-000000000002", status: "queued" } });
    expect(request).toHaveBeenCalledWith("10000000-0000-4000-8000-000000000001", "valid-token");
  });

  it("rejects missing confirmation, invalid sessions, and unconfigured workers", async () => {
    const service = { request: vi.fn() };
    const app = createApp({ config, verifyAccessToken, accountDeletionService: service });
    const invalidConfirmation = await app.request("/api/v1/account/deletion", {
      method: "POST",
      headers: { authorization: "Bearer valid-token", "content-type": "application/json" },
      body: JSON.stringify({ confirmation: "yes" }),
    });
    expect(invalidConfirmation.status).toBe(400);
    expect(service.request).not.toHaveBeenCalled();

    const invalidSession = await app.request("/api/v1/account/deletion", {
      method: "POST",
      headers: { authorization: "Bearer invalid-token", "content-type": "application/json" },
      body: JSON.stringify({ confirmation: "DELETE MY ACCOUNT" }),
    });
    expect(invalidSession.status).toBe(401);

    const unavailableApp = createApp({ config, verifyAccessToken });
    const unavailable = await unavailableApp.request("/api/v1/account/deletion", {
      method: "POST",
      headers: { authorization: "Bearer valid-token", "content-type": "application/json" },
      body: JSON.stringify({ confirmation: "DELETE MY ACCOUNT" }),
    });
    expect(unavailable.status).toBe(503);
  });
});

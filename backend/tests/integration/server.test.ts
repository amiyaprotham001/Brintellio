import { once } from "node:events";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serve } from "@hono/node-server";
import { createApp } from "../../src/app.js";

describe("Node HTTP adapter", () => {
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    server = serve({
      fetch: createApp().fetch,
      hostname: "127.0.0.1",
      port: 0,
    }) as Server;
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a TCP listener");
    origin = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (!server.listening) return;
    const closed = once(server, "close");
    server.close();
    await closed;
  });

  it("serves readiness over a real ephemeral HTTP port", async () => {
    const response = await fetch(`${origin}/health/ready`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
  });
});

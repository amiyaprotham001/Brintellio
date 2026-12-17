import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, fetchApi, requestJson, requestNoContent } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("API client", () => {
  it("uses same-origin credentials, avoids browser caching, and validates JSON responses", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: { id: "project-1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson("/api/v1/projects/1", z.object({ data: z.object({ id: z.string() }) }))).resolves.toEqual({ data: { id: "project-1" } });

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.credentials).toBe("same-origin");
    expect(init?.cache).toBe("no-store");
    expect(new Headers(init?.headers).get("Accept")).toBe("application/json");
  });

  it("hides server error details and retains the safe code and request ID", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      error: { code: "PROJECT_NOT_FOUND", message: "SQL connection string: postgres://secret", requestId: "req_123" },
    }), { status: 404 })));

    await expect(requestJson("/api/v1/projects/missing", z.unknown())).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      code: "PROJECT_NOT_FOUND",
      requestId: "req_123",
      message: "The service could not complete this request.",
    });
  });

  it("rejects malformed success payloads and requires 204 for no-content operations", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: {} }), { status: 200 })));
    await expect(requestJson("/api/v1/projects/1", z.object({ data: z.object({ id: z.string() }) }))).rejects.toMatchObject({ code: "INVALID_RESPONSE" });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    await expect(requestNoContent("/api/v1/projects/1", { method: "DELETE" })).rejects.toBeInstanceOf(ApiError);
  });

  it("adds a valid request ID and retries a failed safe read once", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("temporary network failure"))
      .mockResolvedValueOnce(new Response("ready", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchApi("/api/v1/status");
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    const secondHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(firstHeaders.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
    expect(secondHeaders.get("x-request-id")).toBe(firstHeaders.get("x-request-id"));
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe("same-origin");
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe("no-store");
  });

  it("does not retry mutations and respects caller cancellation", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchApi("/api/v1/projects", { method: "POST", body: "{}" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const controller = new AbortController();
    const cancelledFetch = vi.fn<typeof fetch>((_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal("fetch", cancelledFetch);
    const pending = fetchApi("/api/v1/status", { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toBeDefined();
    expect(cancelledFetch).toHaveBeenCalledTimes(1);
  });
});

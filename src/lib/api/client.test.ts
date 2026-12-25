import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, fetchApi, requestJson, requestNoContent } from "./client";
import { parseDocumentList } from "@/lib/documents/contracts";

afterEach(() => vi.unstubAllGlobals());

describe("API client", () => {
  it("uses same-origin credentials, avoids browser caching, and validates JSON responses", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: { id: "project-1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson("/api/v1/research", z.object({ data: z.object({ id: z.string() }) }))).resolves.toEqual({ data: { id: "project-1" } });

    const [input, init] = fetchMock.mock.calls[0];
    expect(input).toBe("/api/backend/v1/research");
    expect(init?.credentials).toBe("same-origin");
    expect(init?.cache).toBe("no-store");
    expect(new Headers(init?.headers).get("Accept")).toBe("application/json");
  });

  it("hides server error details and retains the safe code and request ID", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      error: { code: "PROJECT_NOT_FOUND", message: "SQL connection string: postgres://secret", requestId: "req_123" },
    }), { status: 404 })));

    await expect(requestJson("/api/v1/research/missing", z.unknown())).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      code: "PROJECT_NOT_FOUND",
      requestId: "req_123",
      message: "The service could not complete this request.",
    });
  });

  it("rejects malformed success payloads and requires 204 for no-content operations", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: {} }), { status: 200 })));
    await expect(requestJson("/api/v1/research", z.object({ data: z.object({ id: z.string() }) }))).rejects.toMatchObject({ code: "INVALID_RESPONSE" });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    await expect(requestNoContent("/api/v1/projects/1", { method: "DELETE" })).rejects.toBeInstanceOf(ApiError);
  });

  it("adds a valid request ID and retries a failed safe read once", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("temporary network failure"))
      .mockResolvedValueOnce(new Response("ready", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchApi("/status");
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
    await fetchApi("/api/v1/research", { method: "POST", body: "{}" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const controller = new AbortController();
    const cancelledFetch = vi.fn<typeof fetch>((_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal("fetch", cancelledFetch);
    const pending = fetchApi("/status", { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toBeDefined();
    expect(cancelledFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["GET", "/api/v1/documents?cursor=next", "/api/backend/v1/documents?cursor=next"],
    ["POST", "/api/v1/documents/upload", "/api/backend/v1/documents/upload"],
    ["POST", "/api/v1/assistant/conversations", "/api/backend/v1/assistant/conversations"],
    ["GET", "/api/v1/research?cursor=next", "/api/backend/v1/research?cursor=next"],
    ["GET", "/api/v1/research/opaque%2Ftask", "/api/backend/v1/research/opaque%2Ftask"],
    ["GET", "/api/v1/verify/task-1", "/api/backend/v1/verify/task-1"],
    ["PATCH", "/api/v1/alerts/alert-1", "/api/backend/v1/alerts/alert-1"],
    ["GET", "/api/v1/billing/state", "/api/backend/v1/billing/state"],
    ["GET", "/api/backend/v1/billing/plans", "/api/backend/v1/billing/plans"],
    ["POST", "/api/backend/v1/billing/portal", "/api/backend/v1/billing/portal"],
    ["POST", "/api/backend/v1/billing/checkout", "/api/backend/v1/billing/checkout"],
    ["GET", "/api/v1/sources?q=policy", "/api/backend/v1/sources?q=policy"],
    ["GET", "/api/v1/discover?sort=recent", "/api/backend/v1/discover?sort=recent"],
    ["GET", "/api/v1/topics/topic-1", "/api/backend/v1/topics/topic-1"],
    ["GET", "/api/v1/articles/article-1", "/api/backend/v1/articles/article-1"],
    ["GET", "/api/v1/digests", "/api/backend/v1/digests"],
    ["GET", "/api/v1/audio/library", "/api/backend/v1/audio/library"],
    ["POST", "/api/v1/translate", "/api/backend/v1/translate"],
  ])("routes %s %s through its explicit BFF path", async (method, logicalPath, expectedPath) => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ data: {} }));
    vi.stubGlobal("fetch", fetchMock);

    await fetchApi(logicalPath, { method });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(expectedPath);
  });

  it("keeps backend document response DTO validation on the canonical BFF transport", async () => {
    const payload = {
      data: [{ id: "doc-1", name: "brief.txt", mimeType: "text/plain", sizeBytes: 12, status: "ready", createdAt: "2026-12-01T10:00:00.000Z", actions: { retry: false, remove: true } }],
      page: { nextCursor: null },
    };
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json(payload));
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchApi("/api/v1/documents");
    const parsed = parseDocumentList(await response.json());

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/backend/v1/documents");
    expect(parsed?.items[0]).toMatchObject({ id: "doc-1", name: "brief.txt", actions: { remove: true } });
  });

  it.each([
    ["GET", "/api/v1/search?q=policy"],
    ["GET", "/api/v1/library"],
    ["POST", "/api/v1/annotations"],
  ])("keeps app-owned %s %s on its Next.js route", async (method, path) => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ data: {} }));
    vi.stubGlobal("fetch", fetchMock);

    await fetchApi(path, { method });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(path);
  });

  it("returns an explicit unavailable response for an unregistered feature route", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchApi("/api/v1/documents/not-a-route", { method: "POST" });

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "API_ROUTE_UNAVAILABLE" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not route unsupported document detail reads to a nonexistent backend handler", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchApi("/api/v1/documents/doc-1");

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "API_ROUTE_UNAVAILABLE" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns unavailable for unsupported canonical BFF paths instead of its generic 404", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchApi("/api/backend/v1/documents/doc-1");

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "API_ROUTE_UNAVAILABLE" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

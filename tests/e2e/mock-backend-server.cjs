const http = require("node:http");

const userId = "00000000-0000-4000-8000-000000000031";
const workspaceId = "30000000-0000-4000-8000-000000000003";
const projectId = "40000000-0000-4000-8000-000000000004";
let streamCancellationCount = 0;

function json(response, status, body) {
  response.setHeader("Content-Type", "application/json");
  response.writeHead(status, { "Cache-Control": "private, no-store" });
  response.end(JSON.stringify(body));
}

function isAuthenticatedRequest(request) {
  const authorization = /^Bearer\s+([^.]+)\.([^.]+)\.([^\s]+)$/i.exec(request.headers.authorization ?? "");
  if (!authorization || request.headers.cookie || request.headers["x-user-id"]) return false;
  try {
    const payload = JSON.parse(Buffer.from(authorization[2], "base64url").toString("utf8"));
    return authorization[3] === "e2e" && payload.sub === userId && payload.aud === "authenticated"
      && payload.role === "authenticated" && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:3202");
  if (request.method === "GET" && url.pathname === "/health") {
    json(response, 200, { status: "ok" });
    return;
  }
  if (request.method === "GET" && url.pathname === "/test/stream-cancellations") {
    json(response, 200, { count: streamCancellationCount });
    return;
  }
  if (!isAuthenticatedRequest(request)) {
    json(response, 401, { error: { code: "UNAUTHENTICATED" } });
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/v1/billing/plans") {
    json(response, 200, { plans: [{ planId: "synthetic-pro" }] });
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/v1/workspaces/personal") {
    json(response, 200, { data: {
      workspace: { id: workspaceId, name: "Authenticated BFF workspace", description: null, type: "personal", actions: { createProject: true } },
      projects: [{ id: projectId, name: "BFF project", description: null, updatedAt: "2026-12-22T00:00:00Z", actions: { edit: true, delete: true } }],
    } });
    return;
  }
  if (request.method === "POST" && /^\/api\/v1\/assistant\/conversations\/[^/]+\/messages$/.test(url.pathname)
    && request.headers.accept === "text/event-stream") {
    response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" });
    response.write('data: {"delta":"first chunk"}\n\n');
    const interval = setInterval(() => response.write(": keep-alive\n\n"), 25);
    response.on("close", () => {
      if (!response.writableEnded) streamCancellationCount += 1;
      clearInterval(interval);
    });
    return;
  }
  if (request.method === "POST" && url.pathname === `/api/v1/workspaces/${workspaceId}/projects`) {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { body = null; }
      if (!body || typeof body.name !== "string") {
        json(response, 400, { error: { code: "VALIDATION_ERROR" } });
        return;
      }
      json(response, 201, { data: { project: {
        id: projectId,
        name: body.name,
        description: body.description ?? null,
        updatedAt: "2026-12-22T00:00:00Z",
        actions: { edit: true, delete: true },
      } } });
    });
    return;
  }
  json(response, 404, { error: { code: "NOT_FOUND" } });
});

server.listen(3202, "127.0.0.1");

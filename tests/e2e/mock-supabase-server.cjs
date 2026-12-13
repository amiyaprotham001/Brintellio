const http = require("node:http");

const user = {
  id: "00000000-0000-4000-8000-000000000031",
  aud: "authenticated",
  role: "authenticated",
  email: "responsive@example.test",
  email_confirmed_at: "2026-01-01T00:00:00.000Z",
  user_metadata: { full_name: "Responsive Test" },
  app_metadata: { provider: "email", providers: ["email"] },
  created_at: "2026-01-01T00:00:00.000Z",
};

function json(response, status, body) {
  response.setHeader("Content-Type", "application/json");
  response.writeHead(status);
  response.end(JSON.stringify(body));
}

function accessToken() {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "none", typ: "JWT" });
  const payload = encode({ sub: user.id, aud: "authenticated", role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${header}.${payload}.synthetic-test-signature`;
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:3201");
  if (request.method === "GET" && url.pathname === "/auth/v1/user") {
    json(response, 200, user);
    return;
  }
  if (request.method === "POST" && url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      let credentials;
      try {
        credentials = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        json(response, 400, { message: "Invalid test credentials" });
        return;
      }
      if (credentials.email !== "responsive@example.test" || credentials.password !== "p34-synthetic-only-password") {
        json(response, 400, { message: "Invalid test credentials" });
        return;
      }
      json(response, 200, {
        access_token: accessToken(),
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: "p34-synthetic-refresh-token",
        user,
      });
    });
    return;
  }
  if (request.method === "POST" && url.pathname === "/auth/v1/logout") {
    response.writeHead(204);
    response.end();
    return;
  }
  if (url.pathname === "/auth/v1/user") {
    json(response, 401, { message: "Missing test session" });
    return;
  }
  json(response, 404, { message: "Not found" });
});

server.listen(3201, "127.0.0.1");

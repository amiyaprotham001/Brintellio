type AssetBinding = {
  fetch(request: Request): Promise<Response>;
};

export type PagesProxyEnvironment = {
  ASSETS: AssetBinding;
  NEXT_ORIGIN?: string;
  NEXT_INTERNAL_ORIGIN?: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
};

const stateChangingMethods = new Set(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const hopByHopHeaders = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

function parseOrigin(value: string | undefined, protocols: string[]): URL | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (!protocols.includes(url.protocol) || url.origin !== value || url.pathname !== "/"
      || url.search || url.hash || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function unavailable(status = 503) {
  return new Response("Application origin is unavailable.", {
    status,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}

function rewriteLocation(headers: Headers, internalOrigins: Set<string>, publicOrigin: string) {
  const location = headers.get("Location");
  if (!location) return;

  try {
    const url = new URL(location);
    if (internalOrigins.has(url.origin)) {
      headers.set("Location", `${publicOrigin}${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    // Relative Location values already resolve against the public Pages URL.
  }
}

export async function handlePagesProxy(request: Request, env: PagesProxyEnvironment): Promise<Response> {
  const publicUrl = new URL(request.url);
  const localHttp = publicUrl.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(publicUrl.hostname);
  if (publicUrl.protocol !== "https:" && !localHttp) return unavailable(400);

  if (request.method === "GET" || request.method === "HEAD") {
    try {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return asset;
    } catch {
      return unavailable(502);
    }
  }

  const nextOrigin = parseOrigin(env.NEXT_ORIGIN, ["https:"]);
  const internalOrigin = parseOrigin(env.NEXT_INTERNAL_ORIGIN, ["http:"]);
  const internalHost = internalOrigin?.hostname;
  const loopbackInternalOrigin = internalOrigin && internalHost
    && ["localhost", "127.0.0.1", "[::1]"].includes(internalHost)
    ? internalOrigin
    : null;
  if (!nextOrigin || !loopbackInternalOrigin || nextOrigin.origin === publicUrl.origin
    || !env.CF_ACCESS_CLIENT_ID || !env.CF_ACCESS_CLIENT_SECRET) return unavailable();

  const origin = request.headers.get("Origin");
  if ((origin && origin !== publicUrl.origin)
    || (stateChangingMethods.has(request.method) && origin !== publicUrl.origin)) {
    return unavailable(403);
  }

  const upstreamUrl = new URL(`${publicUrl.pathname}${publicUrl.search}`, nextOrigin);
  const forwarded = new Request(request, { redirect: "manual" });
  for (const header of hopByHopHeaders) forwarded.headers.delete(header);
  forwarded.headers.set("x-forwarded-host", publicUrl.host);
  forwarded.headers.set("x-forwarded-proto", publicUrl.protocol.slice(0, -1));
  forwarded.headers.set("x-brintellio-public-origin", publicUrl.origin);
  forwarded.headers.set("cf-access-client-id", env.CF_ACCESS_CLIENT_ID);
  forwarded.headers.set("cf-access-client-secret", env.CF_ACCESS_CLIENT_SECRET);

  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) forwarded.headers.set("x-forwarded-for", clientIp);
  else forwarded.headers.delete("x-forwarded-for");

  try {
    const outbound = new Request(upstreamUrl, forwarded);
    if (origin) outbound.headers.set("Origin", origin);
    const upstream = await fetch(outbound);
    const headers = new Headers(upstream.headers);
    rewriteLocation(headers, new Set([nextOrigin.origin, loopbackInternalOrigin.origin]), publicUrl.origin);
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  } catch {
    return unavailable(502);
  }
}

export default {
  fetch(request: Request, env: PagesProxyEnvironment) {
    return handlePagesProxy(request, env);
  },
};

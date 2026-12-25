export type BackendDeploymentEnvironment = "development" | "preview" | "production";

type Environment = Record<string, string | undefined>;

function parseOrigin(value: string | undefined, allowLocalHttp: boolean): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const localHttp = allowLocalHttp && url.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.origin !== value
      || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function getBackendApiOrigin(environment: Environment = process.env): string | null {
  const runtime = environment.NODE_ENV ?? "development";
  const deployment = environment.BRINTELLIO_DEPLOYMENT_ENV;

  if (runtime === "production") {
    if (deployment !== "production" && deployment !== "preview") return null;
    const productionOrigin = parseOrigin(environment.BACKEND_API_ORIGIN_PRODUCTION, false);
    const previewOrigin = parseOrigin(environment.BACKEND_API_ORIGIN_PREVIEW, false);
    if (productionOrigin && previewOrigin && productionOrigin === previewOrigin) return null;
    return deployment === "production" ? productionOrigin : previewOrigin;
  }

  if (deployment && deployment !== "development") return null;
  return parseOrigin(environment.BACKEND_API_ORIGIN, true);
}

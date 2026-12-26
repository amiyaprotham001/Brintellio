import { get as httpGet } from "node:http";
import { get as httpsGet } from "node:https";

const requiredSecrets = {
  SUPABASE_URL: "supabase-url",
  SUPABASE_PUBLISHABLE_KEY: "supabase-publishable-key",
  SUPABASE_SECRET_KEY: "supabase-secret-key",
  STORAGE_UPLOAD_SIGNING_SECRET: "storage-upload-signing-secret",
} as const;

type JsonResponse = Record<string, unknown>;
type JsonRequest = (url: URL, headers: Record<string, string>) => Promise<JsonResponse>;

export class KeyVaultBootstrapError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "KeyVaultBootstrapError";
  }
}

function requestJson(url: URL, headers: Record<string, string>): Promise<JsonResponse> {
  return new Promise((resolve, reject) => {
    const get = url.protocol === "https:" ? httpsGet : httpGet;
    const request = get(url, { headers }, (response) => {
      const status = response.statusCode ?? 0;
      if (status < 200 || status >= 300) {
        response.resume();
        reject(new KeyVaultBootstrapError(`HTTP_STATUS_${status}`));
        return;
      }

      const chunks: Buffer[] = [];
      let responseSize = 0;
      const failResponse = () => reject(new KeyVaultBootstrapError("HTTP_RESPONSE_FAILED"));
      response.on("aborted", failResponse);
      response.on("error", failResponse);
      response.on("data", (chunk: Buffer) => {
        responseSize += chunk.length;
        if (responseSize > 1_048_576) {
          request.destroy(new KeyVaultBootstrapError("RESPONSE_TOO_LARGE"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => {
        try {
          const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("invalid response shape");
          }
          resolve(parsed as JsonResponse);
        } catch {
          reject(new KeyVaultBootstrapError("INVALID_JSON_RESPONSE"));
        }
      });
    });

    request.setTimeout(5_000, () => request.destroy(new KeyVaultBootstrapError("REQUEST_TIMEOUT")));
    request.on("error", () => reject(new KeyVaultBootstrapError("HTTP_REQUEST_FAILED")));
  });
}

function validatedVaultUrl(value: string | undefined): URL {
  let url: URL;
  try {
    url = new URL(value ?? "");
  } catch {
    throw new KeyVaultBootstrapError("KEY_VAULT_URL_INVALID");
  }

  if (
    url.protocol !== "https:"
    || !url.hostname.endsWith(".vault.azure.net")
    || url.username
    || url.password
    || (url.port && url.port !== "443")
    || url.pathname !== "/"
    || url.search
    || url.hash
  ) {
    throw new KeyVaultBootstrapError("KEY_VAULT_URL_INVALID");
  }

  return url;
}

function validatedHttpsOrigin(value: unknown, errorCode: string): string {
  let url: URL;
  try {
    url = new URL(typeof value === "string" ? value : "");
  } catch {
    throw new KeyVaultBootstrapError(errorCode);
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    url.protocol !== "https:"
    || url.username
    || url.password
    || (url.port && url.port !== "443")
    || url.pathname !== "/"
    || url.search
    || url.hash
    || hostname === "localhost"
    || hostname.endsWith(".localhost")
    || hostname.endsWith(".local")
    || hostname === "::1"
    || hostname === "0.0.0.0"
    || hostname.startsWith("127.")
  ) {
    throw new KeyVaultBootstrapError(errorCode);
  }

  return url.origin.toLowerCase();
}

export async function loadKeyVaultSecrets(
  environment: NodeJS.ProcessEnv,
  jsonRequest: JsonRequest = requestJson,
): Promise<void> {
  const vaultUrl = validatedVaultUrl(environment.KEY_VAULT_URL);
  const expectedSupabaseOrigin = validatedHttpsOrigin(
    environment.SUPABASE_URL_EXPECTED,
    "EXPECTED_SUPABASE_URL_INVALID",
  );
  const tokenUrl = new URL("http://169.254.169.254/metadata/identity/oauth2/token");
  tokenUrl.searchParams.set("api-version", "2018-02-01");
  tokenUrl.searchParams.set("resource", "https://vault.azure.net");

  let token: unknown;
  try {
    token = (await jsonRequest(tokenUrl, { Metadata: "true" })).access_token;
  } catch {
    throw new KeyVaultBootstrapError("MANAGED_IDENTITY_TOKEN_REQUEST_FAILED");
  }
  if (typeof token !== "string" || !token) {
    throw new KeyVaultBootstrapError("MANAGED_IDENTITY_TOKEN_MISSING");
  }

  const resolved: Record<string, string> = {};
  for (const [environmentName, secretName] of Object.entries(requiredSecrets)) {
    const secretUrl = new URL(`secrets/${secretName}`, vaultUrl);
    secretUrl.searchParams.set("api-version", "7.4");
    let value: unknown;
    try {
      value = (await jsonRequest(secretUrl, { Authorization: `Bearer ${token}` })).value;
    } catch {
      throw new KeyVaultBootstrapError(`KEY_VAULT_SECRET_UNAVAILABLE:${secretName}`);
    }
    if (typeof value !== "string" || !value || value.length > 65_536) {
      throw new KeyVaultBootstrapError(`KEY_VAULT_SECRET_INVALID:${secretName}`);
    }
    if (environmentName === "SUPABASE_URL" && validatedHttpsOrigin(value, "SUPABASE_URL_INVALID") !== expectedSupabaseOrigin) {
      throw new KeyVaultBootstrapError("SUPABASE_URL_MISMATCH");
    }
    resolved[environmentName] = value;
  }

  Object.assign(environment, resolved);
}

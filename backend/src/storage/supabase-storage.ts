import type { AppConfig } from "../config.js";
import type { SignedStorageUrl, StorageAccess, StorageAdapter, StorageObject, StorageObjectHead } from "./contracts.js";
import { privateBucket } from "./file-validation.js";
import { createUploadGrant } from "./upload-grant.js";

const MAX_SIGNED_URL_SECONDS = 120;

function safeKey(key: string): string {
  const parts = key.split("/");
  if (parts.length !== 4 || parts.some((part) => !part || part === "." || part === ".." || /[\\\u0000-\u001f]/.test(part))) {
    throw new Error("INVALID_OBJECT_KEY");
  }
  return parts.join("/");
}

function boundedSeconds(seconds: number): number {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > MAX_SIGNED_URL_SECONDS) throw new Error("SIGNED_URL_TTL_OUT_OF_RANGE");
  return seconds;
}

function safeSignedUrl(raw: string, origin: URL): string {
  const url = new URL(raw, origin);
  if (url.origin !== origin.origin || !url.pathname.startsWith("/storage/v1/object/")) throw new Error("INVALID_SIGNED_STORAGE_URL");
  return url.toString();
}

async function readBounded(response: Response, maxBytes: number): Promise<Uint8Array> {
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes) throw new Error("OBJECT_EXCEEDS_LIMIT");
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("OBJECT_EXCEEDS_LIMIT");
    }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export class SupabaseStorageAdapter implements StorageAdapter {
  readonly providerId = "supabase-storage";
  private readonly origin: URL;

  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
    this.origin = new URL(config.SUPABASE_URL);
    const localHttp = config.NODE_ENV !== "production" && this.origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(this.origin.hostname);
    if (this.origin.protocol !== "https:" && !localHttp) throw new Error("SUPABASE_STORAGE_REQUIRES_HTTPS");
  }

  async upload(access: StorageAccess, object: StorageObject, signal?: AbortSignal): Promise<StorageObjectHead> {
    this.assertPrivateBucket(object.bucket);
    const response = await this.request(access, "POST", this.objectUrl(object.bucket, object.key), {
      headers: { "content-type": object.contentType, "x-upsert": "false" },
      body: object.bytes,
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw new Error("STORAGE_UPLOAD_FAILED");
    return this.head(access, object.bucket, object.key, signal);
  }

  async download(access: StorageAccess, bucket: string, key: string, maxBytes: number, signal?: AbortSignal): Promise<Uint8Array> {
    this.assertPrivateBucket(bucket);
    const response = await this.request(access, "GET", this.objectUrl(bucket, key), signal ? { signal } : {});
    if (!response.ok) throw new Error("STORAGE_DOWNLOAD_FAILED");
    return readBounded(response, maxBytes);
  }

  async delete(access: StorageAccess, bucket: string, key: string, signal?: AbortSignal): Promise<void> {
    this.assertPrivateBucket(bucket);
    const response = await this.request(access, "DELETE", this.objectUrl(bucket, key), signal ? { signal } : {});
    if (!response.ok && response.status !== 404) throw new Error("STORAGE_DELETE_FAILED");
  }

  async head(access: StorageAccess, bucket: string, key: string, signal?: AbortSignal): Promise<StorageObjectHead> {
    this.assertPrivateBucket(bucket);
    const response = await this.request(access, "GET", this.objectInfoUrl(bucket, key), signal ? { signal } : {});
    if (!response.ok) throw new Error("STORAGE_HEAD_FAILED");
    const body = await response.json() as Record<string, unknown>;
    const metadata = typeof body.metadata === "object" && body.metadata !== null ? body.metadata as Record<string, unknown> : {};
    const size = Number(body.size ?? metadata.size);
    const contentType = typeof body.contentType === "string" ? body.contentType : typeof body.mimetype === "string" ? body.mimetype : null;
    if (!Number.isSafeInteger(size) || size < 0 || !contentType) throw new Error("STORAGE_METADATA_INVALID");
    return { size, contentType, etag: typeof body.eTag === "string" ? body.eTag : typeof body.etag === "string" ? body.etag : null };
  }

  async createSignedUploadUrl(access: StorageAccess, bucket: string, key: string, contentType: string, expiresInSeconds: number): Promise<SignedStorageUrl> {
    this.assertPrivateBucket(bucket);
    const ttl = boundedSeconds(expiresInSeconds);
    const match = /^([0-9a-f-]{36})\/([0-9a-f-]{36})\/([0-9a-f-]{36})\//i.exec(safeKey(key));
    if (!match || !this.config.STORAGE_UPLOAD_SIGNING_SECRET) throw new Error("UPLOAD_GRANT_SIGNING_UNAVAILABLE");
    const expiresAt = new Date(Date.now() + ttl * 1_000).toISOString();
    const grant = createUploadGrant({
      secret: this.config.STORAGE_UPLOAD_SIGNING_SECRET,
      ownerId: access.ownerId,
      workspaceId: match[2]!,
      assetId: match[3]!,
      bucket,
      key,
      contentType,
      expiresAt,
    });
    return {
      url: `/api/v1/storage/uploads/${match[3]}`,
      method: "PUT",
      headers: { "content-type": contentType, "x-storage-upload-grant": grant },
      expiresAt,
    };
  }

  async createSignedDownloadUrl(access: StorageAccess, bucket: string, key: string, expiresInSeconds: number): Promise<SignedStorageUrl> {
    this.assertPrivateBucket(bucket);
    const ttl = boundedSeconds(expiresInSeconds);
    const response = await this.request(access, "POST", this.signUrl("download", bucket, key), { body: JSON.stringify({ expiresIn: ttl }) });
    if (!response.ok) throw new Error("SIGNED_DOWNLOAD_URL_FAILED");
    const body = await response.json() as Record<string, unknown>;
    if (typeof body.signedURL !== "string") throw new Error("SIGNED_DOWNLOAD_URL_INVALID");
    return { url: safeSignedUrl(body.signedURL, this.origin), method: "GET", headers: {}, expiresAt: new Date(Date.now() + ttl * 1_000).toISOString() };
  }

  private assertPrivateBucket(bucket: string) {
    if (bucket !== privateBucket) throw new Error("PRIVATE_BUCKET_REQUIRED");
  }

  private objectUrl(bucket: string, key: string): URL {
    const safe = safeKey(key).split("/").map(encodeURIComponent).join("/");
    return new URL(`/storage/v1/object/${encodeURIComponent(bucket)}/${safe}`, this.origin);
  }

  private objectInfoUrl(bucket: string, key: string): URL {
    const safe = safeKey(key).split("/").map(encodeURIComponent).join("/");
    return new URL(`/storage/v1/object/info/${encodeURIComponent(bucket)}/${safe}`, this.origin);
  }

  private signUrl(kind: "download", bucket: string, key: string): URL {
    const safe = safeKey(key).split("/").map(encodeURIComponent).join("/");
    return new URL(`/storage/v1/object/sign/${encodeURIComponent(bucket)}/${safe}`, this.origin);
  }

  private request(access: StorageAccess, method: string, url: URL, options: RequestInit = {}) {
    if (!access.ownerId || !access.accessToken || !access.apiKey) throw new Error("STORAGE_AUTH_REQUIRED");
    return this.fetcher(url, {
      ...options,
      method,
      headers: {
        apikey: access.apiKey,
        authorization: `Bearer ${access.accessToken}`,
        accept: "application/json",
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...options.headers,
      },
      cache: "no-store",
      redirect: "error",
      signal: options.signal ?? AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
  }
}

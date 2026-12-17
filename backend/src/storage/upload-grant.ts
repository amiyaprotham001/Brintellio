import { createHmac, timingSafeEqual } from "node:crypto";

export type UploadGrantClaims = {
  ownerId: string;
  workspaceId: string;
  assetId: string;
  bucket: string;
  key: string;
  contentType: string;
  expiresAt: string;
};

export function createUploadGrant(input: UploadGrantClaims & { secret: string }): string {
  const payload = Buffer.from(JSON.stringify({
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    assetId: input.assetId,
    bucket: input.bucket,
    key: input.key,
    contentType: input.contentType,
    expiresAt: input.expiresAt,
  })).toString("base64url");
  return `${payload}.${signature(payload, input.secret)}`;
}

export function verifyUploadGrant(token: string, secret: string, now = Date.now()): UploadGrantClaims | null {
  const [payload, suppliedSignature, extra] = token.split(".");
  if (!payload || !suppliedSignature || extra !== undefined) return null;
  const expected = Buffer.from(signature(payload, secret));
  const supplied = Buffer.from(suppliedSignature);
  if (expected.byteLength !== supplied.byteLength || !timingSafeEqual(expected, supplied)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as UploadGrantClaims;
    const expiry = Date.parse(claims.expiresAt);
    if (!claims.ownerId || !claims.workspaceId || !claims.assetId || !claims.bucket || !claims.key
      || !claims.contentType || !Number.isFinite(expiry) || expiry <= now) return null;
    return claims;
  } catch {
    return null;
  }
}

function signature(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}
